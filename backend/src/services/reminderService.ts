import crypto from 'node:crypto';
import {
  CalendarEvent,
  DEFAULT_TIMEZONE,
  Goal,
  ItemType,
  ReminderConfig,
  ReminderJob,
  Task,
  TaskOccurrence,
  UserPreferences,
  addDays,
  formatDateBR,
  formatTaskDueBR,
  generateOccurrenceDates,
  getTodayDateStr,
  zonedDateTimeToUtc,
} from '@organization-app/shared';
import { OrganizationRepository } from '../storage/repository.js';
import { EmailSender } from './emailSender.js';

const RETRY_BACKOFF_MINUTES = [5, 15, 30];
const MAX_ATTEMPTS = 3;

export function computeReminderScheduledUtc(
  config: ReminderConfig,
  baseDate: string | undefined,
  baseTime: string | undefined,
  defaultTime: string,
  timeZone: string,
): Date | null {
  if (!config.enabled) return null;

  if (config.offsetType === 'custom') {
    if (!config.customDate || !config.customTime) return null;
    return zonedDateTimeToUtc(config.customDate, config.customTime, timeZone);
  }

  if (!baseDate) return null;
  const effectiveTime = baseTime || defaultTime || '09:00';
  const baseUtc = zonedDateTimeToUtc(baseDate, effectiveTime, timeZone);

  switch (config.offsetType) {
    case 'at_time':
      return baseUtc;
    case '15m_before':
      return new Date(baseUtc.getTime() - 15 * 60_000);
    case '1h_before':
      return new Date(baseUtc.getTime() - 60 * 60_000);
    case '1d_before':
      return new Date(baseUtc.getTime() - 24 * 60 * 60_000);
    default:
      return null;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class ReminderService {
  constructor(
    private readonly repo: OrganizationRepository,
    private readonly emailSender: EmailSender,
    private readonly appBaseUrl: string,
    private readonly fromEmail: string,
  ) {}

  async cancelJobsForItem(
    itemType: ItemType,
    itemId: string,
    occurrenceDate?: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<number> {
    const existing = await this.repo.listReminderJobsByItem(itemType, itemId);
    let cancelled = 0;
    for (const job of existing) {
      if (occurrenceDate && job.occurrenceDate !== occurrenceDate) continue;
      if (job.status === 'PENDING') {
        job.status = 'CANCELLED';
        job.updatedAt = nowIso;
        await this.repo.putReminderJob(job);
        cancelled += 1;
      }
    }
    return cancelled;
  }

  async syncTaskReminders(
    task: Task,
    occurrences: TaskOccurrence[],
    prefs: UserPreferences,
    now: Date = new Date(),
  ): Promise<void> {
    const nowIso = now.toISOString();
    await this.cancelJobsForItem('task', task.id, undefined, nowIso);

    if (!prefs.remindersEnabled || task.archived) return;
    if (task.status === 'concluida' || task.status === 'cancelada') return;

    const tz = prefs.timezone || DEFAULT_TIMEZONE;

    if (!task.recurrence) {
      await this.scheduleConfigs({
        itemType: 'task',
        itemId: task.id,
        itemTitle: task.title,
        itemStatus: task.status,
        baseDate: task.dueDate,
        baseTime: task.dueTime,
        relevantDateLabel: formatTaskDueBR(task.dueDate, task.dueTime),
        reminders: task.reminders,
        prefs,
        now,
      });
      return;
    }

    // For recurring tasks, schedule reminders for the next 14 days of open occurrences
    const today = getTodayDateStr(tz, now);
    const horizon = addDays(today, 14);
    const occMap = new Map(occurrences.map((o) => [o.occurrenceDate, o]));
    const dates = generateOccurrenceDates(task.recurrence, today, horizon);

    for (const occDate of dates) {
      const saved = occMap.get(occDate);
      const status = saved?.status ?? 'pendente';
      if (status === 'concluida' || status === 'cancelada' || status === 'ignorada') continue;
      const effectiveDate = saved?.overrideDueDate ?? occDate;
      const effectiveTime = saved?.overrideDueTime ?? task.dueTime;
      const effectiveTitle = saved?.overrideTitle ?? task.title;
      const effectiveReminders = saved?.overrideReminders ?? task.reminders;

      await this.scheduleConfigs({
        itemType: 'task',
        itemId: task.id,
        occurrenceDate: occDate,
        itemTitle: effectiveTitle,
        itemStatus: status,
        baseDate: effectiveDate,
        baseTime: effectiveTime,
        relevantDateLabel: formatTaskDueBR(effectiveDate, effectiveTime),
        reminders: effectiveReminders,
        prefs,
        now,
      });
    }
  }

  async syncGoalReminders(
    goal: Goal,
    prefs: UserPreferences,
    now: Date = new Date(),
  ): Promise<void> {
    const nowIso = now.toISOString();
    await this.cancelJobsForItem('goal', goal.id, undefined, nowIso);

    if (!prefs.remindersEnabled) return;
    if (goal.status === 'concluida' || goal.progress >= 100) return;

    await this.scheduleConfigs({
      itemType: 'goal',
      itemId: goal.id,
      itemTitle: goal.title,
      itemStatus: `${goal.status} (${goal.progress}%)`,
      baseDate: goal.deadline,
      baseTime: prefs.defaultReminderTime || '09:00',
      relevantDateLabel: `Prazo: ${formatDateBR(goal.deadline)}`,
      reminders: goal.reminders,
      prefs,
      now,
    });
  }

  async syncEventReminders(
    event: CalendarEvent,
    prefs: UserPreferences,
    now: Date = new Date(),
  ): Promise<void> {
    const nowIso = now.toISOString();
    await this.cancelJobsForItem('event', event.id, undefined, nowIso);

    if (!prefs.remindersEnabled) return;

    const dateLabel =
      event.startDate === event.endDate
        ? formatTaskDueBR(event.startDate, event.allDay ? undefined : event.startTime)
        : `${formatDateBR(event.startDate)} até ${formatDateBR(event.endDate)}`;

    await this.scheduleConfigs({
      itemType: 'event',
      itemId: event.id,
      itemTitle: event.title,
      itemStatus: 'agendado',
      baseDate: event.startDate,
      baseTime: event.allDay ? prefs.defaultReminderTime || '09:00' : event.startTime,
      relevantDateLabel: dateLabel,
      reminders: event.reminders,
      prefs,
      now,
    });
  }

  private async scheduleConfigs(params: {
    itemType: ItemType;
    itemId: string;
    occurrenceDate?: string;
    itemTitle: string;
    itemStatus: string;
    baseDate?: string;
    baseTime?: string;
    relevantDateLabel: string;
    reminders: ReminderConfig[];
    prefs: UserPreferences;
    now: Date;
  }): Promise<void> {
    const tz = params.prefs.timezone || DEFAULT_TIMEZONE;
    const nowIso = params.now.toISOString();

    for (const cfg of params.reminders) {
      const scheduledUtc = computeReminderScheduledUtc(
        cfg,
        params.baseDate,
        params.baseTime,
        params.prefs.defaultReminderTime || '09:00',
        tz,
      );
      if (!scheduledUtc) continue;
      // Only schedule reminders that are not already far in the past (> 15 min ago)
      if (scheduledUtc.getTime() < params.now.getTime() - 15 * 60_000) continue;

      const job: ReminderJob = {
        id: `rem_${crypto.randomUUID()}`,
        itemType: params.itemType,
        itemId: params.itemId,
        occurrenceDate: params.occurrenceDate,
        reminderConfigId: cfg.id,
        itemTitle: params.itemTitle,
        itemStatus: params.itemStatus,
        relevantDateLabel: params.relevantDateLabel,
        scheduledAtUtc: scheduledUtc.toISOString(),
        status: 'PENDING',
        attempts: 0,
        maxAttempts: MAX_ATTEMPTS,
        logs: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await this.repo.putReminderJob(job);
    }
  }

  private async isItemStillActiveForReminder(job: ReminderJob): Promise<{ active: boolean; currentStatus: string }> {
    if (job.itemType === 'task') {
      const task = await this.repo.getTask(job.itemId);
      if (!task || task.archived || task.status === 'concluida' || task.status === 'cancelada') {
        return { active: false, currentStatus: task?.status ?? 'excluida' };
      }
      if (job.occurrenceDate) {
        const occ = await this.repo.getOccurrence(job.itemId, job.occurrenceDate);
        if (occ && (occ.status === 'concluida' || occ.status === 'cancelada' || occ.status === 'ignorada')) {
          return { active: false, currentStatus: occ.status };
        }
        return { active: true, currentStatus: occ?.status ?? 'pendente' };
      }
      return { active: true, currentStatus: task.status };
    }

    if (job.itemType === 'goal') {
      const goal = await this.repo.getGoal(job.itemId);
      if (!goal || goal.status === 'concluida' || goal.progress >= 100) {
        return { active: false, currentStatus: goal?.status ?? 'excluida' };
      }
      return { active: true, currentStatus: `${goal.status} (${goal.progress}%)` };
    }

    const event = await this.repo.getEvent(job.itemId);
    if (!event) return { active: false, currentStatus: 'excluido' };
    return { active: true, currentStatus: 'agendado' };
  }

  async dispatchDueReminders(
    recipientEmail: string,
    now: Date = new Date(),
  ): Promise<{ sent: number; cancelled: number; retried: number; failed: number }> {
    const nowIso = now.toISOString();
    const dueJobs = await this.repo.listDuePendingReminderJobs(nowIso);
    const stats = { sent: 0, cancelled: 0, retried: 0, failed: 0 };

    for (const job of dueJobs) {
      // Atomic claim prevents duplicate sends even under concurrent invocations
      const claimed = await this.repo.claimReminderJobForSending(job.id, nowIso);
      if (!claimed) continue;

      const check = await this.isItemStillActiveForReminder(job);
      if (!check.active) {
        job.status = 'CANCELLED';
        job.itemStatus = check.currentStatus;
        job.updatedAt = nowIso;
        await this.repo.putReminderJob(job);
        stats.cancelled += 1;
        continue;
      }

      const routePath =
        job.itemType === 'task'
          ? `/tarefas?item=${encodeURIComponent(job.itemId)}`
          : job.itemType === 'goal'
            ? `/metas?item=${encodeURIComponent(job.itemId)}`
            : `/calendario?item=${encodeURIComponent(job.itemId)}`;
      const deepLink = `${this.appBaseUrl}${routePath}`;
      const typeLabel =
        job.itemType === 'task' ? 'Tarefa' : job.itemType === 'goal' ? 'Meta' : 'Evento';

      const subject = `Lembrete (${typeLabel}): ${job.itemTitle}`;
      const textBody = [
        `Lembrete de ${typeLabel}`,
        '',
        `Título: ${job.itemTitle}`,
        `Data: ${job.relevantDateLabel}`,
        `Status atual: ${check.currentStatus}`,
        '',
        `Abrir no aplicativo (requer login): ${deepLink}`,
      ].join('\n');

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #1e293b;">
          <div style="background: #2563eb; color: #ffffff; padding: 16px 20px; border-radius: 10px 10px 0 0;">
            <strong style="font-size: 16px;">Lembrete · ${escapeHtml(typeLabel)}</strong>
          </div>
          <div style="border: 1px solid #e2e8f0; border-top: none; padding: 20px; border-radius: 0 0 10px 10px;">
            <h2 style="margin: 0 0 12px; font-size: 18px; color: #0f172a;">${escapeHtml(job.itemTitle)}</h2>
            <p style="margin: 4px 0; font-size: 14px;"><strong>Data:</strong> ${escapeHtml(job.relevantDateLabel)}</p>
            <p style="margin: 4px 0 18px; font-size: 14px;"><strong>Status:</strong> ${escapeHtml(check.currentStatus)}</p>
            <a href="${escapeHtml(deepLink)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 14px;">
              Abrir no aplicativo
            </a>
            <p style="margin-top: 16px; font-size: 12px; color: #64748b;">
              O acesso ao item continua exigindo autenticação com sua conta exclusiva.
            </p>
          </div>
        </div>
      `;

      job.attempts += 1;
      job.itemStatus = check.currentStatus;

      try {
        const res = await this.emailSender.send({
          to: recipientEmail,
          from: this.fromEmail,
          subject,
          htmlBody,
          textBody,
        });
        job.status = 'SENT';
        job.sentAtUtc = nowIso;
        job.nextAttemptAtUtc = undefined;
        job.lastError = undefined;
        job.logs.push({
          attemptedAt: nowIso,
          success: true,
          messageId: res.messageId,
        });
        job.updatedAt = nowIso;
        await this.repo.putReminderJob(job);
        stats.sent += 1;
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        job.lastError = message;
        job.logs.push({
          attemptedAt: nowIso,
          success: false,
          error: message,
        });
        if (job.attempts < job.maxAttempts) {
          const backoffMin = RETRY_BACKOFF_MINUTES[job.attempts - 1] ?? 15;
          job.status = 'PENDING';
          job.nextAttemptAtUtc = new Date(now.getTime() + backoffMin * 60_000).toISOString();
          stats.retried += 1;
        } else {
          job.status = 'FAILED';
          job.nextAttemptAtUtc = undefined;
          stats.failed += 1;
        }
        job.updatedAt = nowIso;
        await this.repo.putReminderJob(job);
      }
    }

    return stats;
  }
}
