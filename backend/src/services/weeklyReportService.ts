import {
  DEFAULT_TIMEZONE,
  UserPreferences,
  addDays,
  computeGoalMetrics,
  formatDateBR,
  formatTaskDueBR,
  getIsoWeekKey,
  getTodayDateStr,
  getZonedParts,
  isItemOverdue,
  resolveTaskDisplayItems,
} from '@organization-app/shared';
import { OrganizationRepository } from '../storage/repository.js';
import { EmailSender } from './emailSender.js';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface WeeklyReportSummary {
  periodStartIso: string;
  generatedAtIso: string;
  tasksCreatedInPeriod: number;
  tasksCompletedInPeriod: number;
  completedTasks: Array<{ title: string; completedAt: string; isRecurring: boolean }>;
  pendingCount: number;
  overdueTasks: Array<{ title: string; dueLabel: string; isRecurring: boolean }>;
  recurringSummary: Array<{ title: string; completedCount: number; pendingCount: number; overdueCount: number }>;
  activeGoals: Array<{
    id: string;
    title: string;
    progress: number;
    previousProgress: number | null;
    delta: number | null;
    remainingDays: number;
    overdueDays: number;
    deadline: string;
  }>;
  upcomingEvents: Array<{ title: string; dateLabel: string }>;
  upcomingDeadlines: Array<{ title: string; type: 'Tarefa' | 'Meta'; dateLabel: string }>;
}

export function shouldSendWeeklyReportNow(
  prefs: UserPreferences,
  now: Date = new Date(),
): { shouldSend: boolean; weekKey: string } {
  const tz = prefs.timezone || DEFAULT_TIMEZONE;
  const weekKey = getIsoWeekKey(now, tz);
  if (!prefs.weeklyReport.enabled) {
    return { shouldSend: false, weekKey };
  }
  if (prefs.weeklyReport.lastSentWeekKey === weekKey) {
    return { shouldSend: false, weekKey };
  }

  const parts = getZonedParts(now, tz);
  if (parts.weekday !== prefs.weeklyReport.dayOfWeek) {
    return { shouldSend: false, weekKey };
  }

  const [targetH, targetM] = (prefs.weeklyReport.time || '08:00').split(':').map(Number);
  const nowMinutes = parts.hour * 60 + parts.minute;
  const targetMinutes = targetH * 60 + targetM;
  // Trigger once current local time reaches or passes configured time on that day
  return { shouldSend: nowMinutes >= targetMinutes, weekKey };
}

export class WeeklyReportService {
  constructor(
    private readonly repo: OrganizationRepository,
    private readonly emailSender: EmailSender,
    private readonly appBaseUrl: string,
    private readonly fromEmail: string,
  ) {}

  async buildReport(prefs: UserPreferences, now: Date = new Date()): Promise<WeeklyReportSummary> {
    const tz = prefs.timezone || DEFAULT_TIMEZONE;
    const today = getTodayDateStr(tz, now);
    const next7 = addDays(today, 7);
    const periodStartIso =
      prefs.weeklyReport.lastSentAt || new Date(now.getTime() - 7 * 86_400_000).toISOString();

    const [tasks, occurrences, goals, events] = await Promise.all([
      this.repo.listTasks(),
      this.repo.listOccurrences(),
      this.repo.listGoals(),
      this.repo.listEvents(),
    ]);

    const activeTasks = tasks.filter((t) => !t.archived);
    const resolved = resolveTaskDisplayItems(activeTasks, occurrences, addDays(today, -30), next7, today);

    const tasksCreatedInPeriod = activeTasks.filter((t) => t.createdAt >= periodStartIso).length;

    const completedTasks: WeeklyReportSummary['completedTasks'] = [];
    for (const item of resolved) {
      if (item.status === 'concluida' && item.completedAt && item.completedAt >= periodStartIso) {
        completedTasks.push({
          title: item.title,
          completedAt: item.completedAt,
          isRecurring: item.isRecurring,
        });
      }
    }

    const openItems = resolved.filter(
      (i) => i.status === 'pendente' || i.status === 'em_andamento',
    );
    const overdueItems = openItems.filter((i) =>
      isItemOverdue(i.dueDate, i.dueTime, i.status, tz, now),
    );

    // Summarize recurring series without listing dozens of future repetitions
    const recurringTasks = activeTasks.filter((t) => Boolean(t.recurrence));
    const recurringSummary: WeeklyReportSummary['recurringSummary'] = recurringTasks.map((rt) => {
      const taskItems = resolved.filter((i) => i.taskId === rt.id);
      const completedCount = taskItems.filter(
        (i) => i.status === 'concluida' && i.completedAt && i.completedAt >= periodStartIso,
      ).length;
      const overdueCount = taskItems.filter(
        (i) =>
          (i.status === 'pendente' || i.status === 'em_andamento') &&
          isItemOverdue(i.dueDate, i.dueTime, i.status, tz, now),
      ).length;
      const pendingCount = taskItems.filter(
        (i) =>
          (i.status === 'pendente' || i.status === 'em_andamento') &&
          !isItemOverdue(i.dueDate, i.dueTime, i.status, tz, now),
      ).length;
      return {
        title: rt.title,
        completedCount,
        pendingCount,
        overdueCount,
      };
    });

    const prevSnap = prefs.weeklyReport.lastGoalProgressSnapshot || {};
    const activeGoals = goals
      .filter((g) => g.status !== 'concluida')
      .map((g) => {
        const m = computeGoalMetrics(g, tz, now);
        const prev = typeof prevSnap[g.id] === 'number' ? prevSnap[g.id] : null;
        return {
          id: g.id,
          title: g.title,
          progress: g.progress,
          previousProgress: prev,
          delta: prev !== null ? g.progress - prev : null,
          remainingDays: m.remainingDays,
          overdueDays: m.overdueDays,
          deadline: g.deadline,
        };
      });

    const upcomingEvents = events
      .filter((e) => e.endDate >= today && e.startDate <= next7)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((e) => ({
        title: e.title,
        dateLabel:
          e.startDate === e.endDate
            ? formatTaskDueBR(e.startDate, e.allDay ? undefined : e.startTime)
            : `${formatDateBR(e.startDate)} até ${formatDateBR(e.endDate)}`,
      }));

    const upcomingDeadlines: WeeklyReportSummary['upcomingDeadlines'] = [];
    for (const item of openItems) {
      if (!item.isRecurring && item.dueDate && item.dueDate >= today && item.dueDate <= next7) {
        upcomingDeadlines.push({
          title: item.title,
          type: 'Tarefa',
          dateLabel: formatTaskDueBR(item.dueDate, item.dueTime),
        });
      }
    }
    for (const g of activeGoals) {
      if (g.deadline >= today && g.deadline <= next7) {
        upcomingDeadlines.push({
          title: g.title,
          type: 'Meta',
          dateLabel: formatDateBR(g.deadline),
        });
      }
    }

    return {
      periodStartIso,
      generatedAtIso: now.toISOString(),
      tasksCreatedInPeriod,
      tasksCompletedInPeriod: completedTasks.length,
      completedTasks: completedTasks.slice(0, 20),
      pendingCount: openItems.length,
      overdueTasks: overdueItems.slice(0, 20).map((i) => ({
        title: i.title,
        dueLabel: formatTaskDueBR(i.dueDate, i.dueTime),
        isRecurring: i.isRecurring,
      })),
      recurringSummary,
      activeGoals,
      upcomingEvents,
      upcomingDeadlines,
    };
  }

  renderEmail(
    summary: WeeklyReportSummary,
    isTest: boolean,
  ): { subject: string; htmlBody: string; textBody: string } {
    const prefix = isTest ? '[TESTE] ' : '';
    const subject = `${prefix}Relatório Semanal de Organização`;

    const textLines: string[] = [
      `${prefix}RELATÓRIO SEMANAL`,
      '',
      `Resumo do período:`,
      `- Tarefas criadas: ${summary.tasksCreatedInPeriod}`,
      `- Tarefas concluídas: ${summary.tasksCompletedInPeriod}`,
      `- Tarefas pendentes: ${summary.pendingCount}`,
      `- Tarefas atrasadas: ${summary.overdueTasks.length}`,
      `- Metas ativas: ${summary.activeGoals.length}`,
      '',
    ];

    if (summary.overdueTasks.length > 0) {
      textLines.push('Tarefas atrasadas:');
      for (const t of summary.overdueTasks) {
        textLines.push(`  • ${t.title} (${t.dueLabel})`);
      }
      textLines.push('');
    }

    if (summary.completedTasks.length > 0) {
      textLines.push('Concluídas desde o último relatório:');
      for (const t of summary.completedTasks) {
        textLines.push(`  • ${t.title}`);
      }
      textLines.push('');
    }

    if (summary.recurringSummary.length > 0) {
      textLines.push('Resumo de tarefas recorrentes:');
      for (const r of summary.recurringSummary) {
        textLines.push(
          `  • ${r.title}: ${r.completedCount} concluída(s), ${r.overdueCount} atrasada(s), ${r.pendingCount} pendente(s)`,
        );
      }
      textLines.push('');
    }

    if (summary.activeGoals.length > 0) {
      textLines.push('Metas ativas:');
      for (const g of summary.activeGoals) {
        const deltaStr =
          g.delta !== null ? ` (${g.delta >= 0 ? '+' : ''}${g.delta}% desde o último relatório)` : '';
        const prazoStr =
          g.overdueDays > 0
            ? `atrasada há ${g.overdueDays} dia(s)`
            : `faltam ${g.remainingDays} dia(s)`;
        textLines.push(`  • ${g.title}: ${g.progress}%${deltaStr} — ${prazoStr}`);
      }
      textLines.push('');
    }

    if (summary.upcomingEvents.length > 0 || summary.upcomingDeadlines.length > 0) {
      textLines.push('Próximos 7 dias:');
      for (const e of summary.upcomingEvents) {
        textLines.push(`  • [Evento] ${e.title} (${e.dateLabel})`);
      }
      for (const d of summary.upcomingDeadlines) {
        textLines.push(`  • [${d.type}] ${d.title} (${d.dateLabel})`);
      }
      textLines.push('');
    }

    textLines.push(`Abrir aplicativo: ${this.appBaseUrl}`);

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; line-height: 1.5;">
        <div style="background: #1d4ed8; color: #ffffff; padding: 20px; border-radius: 12px 12px 0 0;">
          <h1 style="margin: 0; font-size: 20px;">${escapeHtml(subject)}</h1>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.9;">Resumo automático das suas tarefas, metas e agenda</p>
        </div>
        <div style="border: 1px solid #e2e8f0; border-top: none; padding: 20px; border-radius: 0 0 12px 12px; background: #ffffff;">
          <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse: collapse; margin-bottom: 16px;">
            <tr>
              <td style="background: #f8fafc; border-radius: 8px; text-align: center; width: 25%;">
                <div style="font-size: 22px; font-weight: 700; color: #16a34a;">${summary.tasksCompletedInPeriod}</div>
                <div style="font-size: 12px; color: #475569;">Concluídas</div>
              </td>
              <td style="background: #f8fafc; border-radius: 8px; text-align: center; width: 25%;">
                <div style="font-size: 22px; font-weight: 700; color: #2563eb;">${summary.tasksCreatedInPeriod}</div>
                <div style="font-size: 12px; color: #475569;">Criadas</div>
              </td>
              <td style="background: #f8fafc; border-radius: 8px; text-align: center; width: 25%;">
                <div style="font-size: 22px; font-weight: 700; color: #0f172a;">${summary.pendingCount}</div>
                <div style="font-size: 12px; color: #475569;">Pendentes</div>
              </td>
              <td style="background: #fef2f2; border-radius: 8px; text-align: center; width: 25%;">
                <div style="font-size: 22px; font-weight: 700; color: #dc2626;">${summary.overdueTasks.length}</div>
                <div style="font-size: 12px; color: #991b1b;">Atrasadas</div>
              </td>
            </tr>
          </table>

          ${
            summary.overdueTasks.length > 0
              ? `<h2 style="font-size: 15px; color: #dc2626; margin: 16px 0 8px;">Tarefas atrasadas</h2>
                 <ul style="padding-left: 18px; margin: 0 0 12px;">
                   ${summary.overdueTasks
                     .map(
                       (t) =>
                         `<li style="margin-bottom: 4px; font-size: 14px;"><strong>${escapeHtml(t.title)}</strong> · ${escapeHtml(t.dueLabel)}</li>`,
                     )
                     .join('')}
                 </ul>`
              : ''
          }

          ${
            summary.completedTasks.length > 0
              ? `<h2 style="font-size: 15px; color: #16a34a; margin: 16px 0 8px;">Concluídas desde o último relatório</h2>
                 <ul style="padding-left: 18px; margin: 0 0 12px;">
                   ${summary.completedTasks
                     .map((t) => `<li style="margin-bottom: 4px; font-size: 14px;">${escapeHtml(t.title)}</li>`)
                     .join('')}
                 </ul>`
              : ''
          }

          ${
            summary.recurringSummary.length > 0
              ? `<h2 style="font-size: 15px; margin: 16px 0 8px;">Resumo de tarefas recorrentes</h2>
                 <ul style="padding-left: 18px; margin: 0 0 12px;">
                   ${summary.recurringSummary
                     .map(
                       (r) =>
                         `<li style="margin-bottom: 4px; font-size: 14px;"><strong>${escapeHtml(r.title)}</strong>: ${r.completedCount} concluída(s), ${r.overdueCount} atrasada(s), ${r.pendingCount} pendente(s)</li>`,
                     )
                     .join('')}
                 </ul>`
              : ''
          }

          ${
            summary.activeGoals.length > 0
              ? `<h2 style="font-size: 15px; margin: 16px 0 8px;">Progresso das metas ativas</h2>
                 ${summary.activeGoals
                   .map((g) => {
                     const deltaBadge =
                       g.delta !== null
                         ? `<span style="color: ${g.delta >= 0 ? '#16a34a' : '#dc2626'}; font-weight: 600;">(${g.delta >= 0 ? '+' : ''}${g.delta}%)</span>`
                         : '';
                     const prazo =
                       g.overdueDays > 0
                         ? `<span style="color: #dc2626;">Atrasada há ${g.overdueDays} dia(s)</span>`
                         : `Faltam ${g.remainingDays} dia(s)`;
                     return `
                       <div style="margin-bottom: 12px; padding: 10px; background: #f8fafc; border-radius: 8px;">
                         <div style="font-size: 14px; font-weight: 600;">${escapeHtml(g.title)} · ${g.progress}% ${deltaBadge}</div>
                         <div style="background: #e2e8f0; height: 8px; border-radius: 4px; margin: 6px 0; overflow: hidden;">
                           <div style="background: #2563eb; width: ${g.progress}%; height: 100%;"></div>
                         </div>
                         <div style="font-size: 12px; color: #475569;">Prazo: ${formatDateBR(g.deadline)} · ${prazo}</div>
                       </div>
                     `;
                   })
                   .join('')}`
              : ''
          }

          ${
            summary.upcomingEvents.length > 0 || summary.upcomingDeadlines.length > 0
              ? `<h2 style="font-size: 15px; margin: 16px 0 8px;">Próximos 7 dias</h2>
                 <ul style="padding-left: 18px; margin: 0 0 12px;">
                   ${summary.upcomingEvents
                     .map(
                       (e) =>
                         `<li style="margin-bottom: 4px; font-size: 14px;"><strong>[Evento]</strong> ${escapeHtml(e.title)} · ${escapeHtml(e.dateLabel)}</li>`,
                     )
                     .join('')}
                   ${summary.upcomingDeadlines
                     .map(
                       (d) =>
                         `<li style="margin-bottom: 4px; font-size: 14px;"><strong>[${escapeHtml(d.type)}]</strong> ${escapeHtml(d.title)} · ${escapeHtml(d.dateLabel)}</li>`,
                     )
                     .join('')}
                 </ul>`
              : ''
          }

          <div style="margin-top: 20px; text-align: center;">
            <a href="${escapeHtml(this.appBaseUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600; font-size: 14px;">
              Abrir aplicativo
            </a>
          </div>
        </div>
      </div>
    `;

    return { subject, htmlBody, textBody: textLines.join('\n') };
  }

  async sendReport(
    prefs: UserPreferences,
    options: { isTest: boolean; now?: Date },
  ): Promise<{ messageId: string; summary: WeeklyReportSummary }> {
    const now = options.now ?? new Date();
    const summary = await this.buildReport(prefs, now);
    const { subject, htmlBody, textBody } = this.renderEmail(summary, options.isTest);
    const res = await this.emailSender.send({
      to: prefs.recipientEmail,
      from: this.fromEmail,
      subject,
      htmlBody,
      textBody,
    });

    if (!options.isTest) {
      const tz = prefs.timezone || DEFAULT_TIMEZONE;
      const weekKey = getIsoWeekKey(now, tz);
      const snapshot: Record<string, number> = {};
      for (const g of summary.activeGoals) {
        snapshot[g.id] = g.progress;
      }
      const updatedPrefs: UserPreferences = {
        ...prefs,
        weeklyReport: {
          ...prefs.weeklyReport,
          lastSentAt: now.toISOString(),
          lastSentWeekKey: weekKey,
          lastGoalProgressSnapshot: snapshot,
        },
        updatedAt: now.toISOString(),
        version: prefs.version + 1,
      };
      await this.repo.putPreferences(updatedPrefs, prefs.version);
    }

    return { messageId: res.messageId, summary };
  }

  async runScheduledCheck(now: Date = new Date()): Promise<{ sent: boolean; messageId?: string }> {
    const prefs = await this.repo.getPreferences();
    if (!prefs) return { sent: false };
    const check = shouldSendWeeklyReportNow(prefs, now);
    if (!check.shouldSend) return { sent: false };
    const result = await this.sendReport(prefs, { isTest: false, now });
    return { sent: true, messageId: result.messageId };
  }
}
