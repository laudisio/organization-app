import crypto from 'node:crypto';
import {
  BootstrapPayload,
  CalendarEvent,
  ContentItem,
  ContentKind,
  ContentStatus,
  DEFAULT_TAGS,
  DEFAULT_TIMEZONE,
  Goal,
  GoalProgressEntry,
  GoalStatus,
  HistoryActivityType,
  HistoryEntry,
  OccurrenceStatus,
  Priority,
  RecurrenceRule,
  RecurringEditScope,
  ReminderConfig,
  Tag,
  Task,
  TaskOccurrence,
  TaskStatus,
  UserPreferences,
  addDays,
  formatDateBR,
  formatRecurrenceSummaryPT,
  isValidDateStr,
  isValidTimeStr,
  isValidTimeZone,
  validateEventDates,
  validateGoalDates,
  validateProgress,
  validateRecurrence,
  validateReminders,
} from '@organization-app/shared';
import { HttpError } from '../auth.js';
import { OrganizationRepository } from '../storage/repository.js';
import { ReminderService } from './reminderService.js';
import { WeeklyReportService } from './weeklyReportService.js';

export interface CreateTaskInput {
  title: string;
  description?: string;
  tagIds?: string[];
  priority?: Priority;
  dueDate?: string;
  dueTime?: string;
  status?: TaskStatus;
  reminders?: ReminderConfig[];
  recurrence?: RecurrenceRule | null;
}

export interface UpdateTaskInput extends Partial<CreateTaskInput> {
  archived?: boolean;
  version?: number;
  scope?: RecurringEditScope;
  occurrenceDate?: string;
}

export interface UpdateOccurrenceInput {
  status?: OccurrenceStatus;
  overrideTitle?: string;
  overrideDescription?: string;
  overrideTagIds?: string[];
  overridePriority?: Priority;
  overrideDueDate?: string;
  overrideDueTime?: string;
  overrideReminders?: ReminderConfig[];
  version?: number;
}

export interface CreateGoalInput {
  title: string;
  description?: string;
  tagIds?: string[];
  startDate: string;
  deadline: string;
  progress?: number;
  status?: GoalStatus;
  notes?: string;
  reminders?: ReminderConfig[];
}

export interface UpdateGoalInput extends Partial<CreateGoalInput> {
  version?: number;
}

export interface UpdateGoalProgressInput {
  progress: number;
  note?: string;
  version?: number;
}

export interface CreateContentInput {
  title: string;
  kind?: ContentKind;
  status?: ContentStatus;
  platform?: string;
  progressNote?: string;
  notes?: string;
}

export interface UpdateContentInput extends Partial<CreateContentInput> {
  version?: number;
}

export interface CreateEventInput {
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  allDay?: boolean;
  color?: string;
  tagIds?: string[];
  reminders?: ReminderConfig[];
}

export interface UpdateEventInput extends Partial<CreateEventInput> {
  version?: number;
}

export class OrganizationService {
  constructor(
    private readonly repo: OrganizationRepository,
    private readonly reminderService: ReminderService,
    private readonly weeklyReportService: WeeklyReportService,
    private readonly defaultEmail: string,
  ) {}

  async ensurePreferences(nowIso: string = new Date().toISOString()): Promise<UserPreferences> {
    const existing = await this.repo.getPreferences();
    if (existing) return existing;

    const initial: UserPreferences = {
      id: 'preferences',
      theme: 'system',
      timezone: DEFAULT_TIMEZONE,
      recipientEmail: this.defaultEmail,
      remindersEnabled: true,
      defaultReminderTime: '09:00',
      weeklyReport: {
        enabled: true,
        dayOfWeek: 5, // Sexta-feira
        time: '08:00',
        lastSentAt: null,
        lastSentWeekKey: null,
        lastGoalProgressSnapshot: {},
      },
      updatedAt: nowIso,
      version: 1,
    };
    return this.repo.putPreferences(initial);
  }

  async ensureDefaultTags(nowIso: string = new Date().toISOString()): Promise<Tag[]> {
    const existing = await this.repo.listTags();
    if (existing.length > 0) return existing;

    const created: Tag[] = [];
    for (const seed of DEFAULT_TAGS) {
      const tag: Tag = {
        id: `tag_${crypto.randomUUID()}`,
        name: seed.name,
        color: seed.color,
        createdAt: nowIso,
        updatedAt: nowIso,
        version: 1,
      };
      await this.repo.putTag(tag);
      created.push(tag);
    }
    return created;
  }

  async getBootstrap(): Promise<BootstrapPayload> {
    const nowIso = new Date().toISOString();
    const [preferences, tags, tasks, occurrences, goals, contents, events, history, reminderJobs] =
      await Promise.all([
        this.ensurePreferences(nowIso),
        this.ensureDefaultTags(nowIso),
        this.repo.listTasks(),
        this.repo.listOccurrences(),
        this.repo.listGoals(),
        this.repo.listContents(),
        this.repo.listEvents(),
        this.repo.listHistory(),
        this.repo.listReminderJobs(),
      ]);

    return {
      tasks,
      occurrences,
      goals,
      contents,
      events,
      tags,
      history,
      preferences,
      reminderJobs,
    };
  }

  private async logHistory(params: {
    activityType: HistoryActivityType;
    itemType: 'task' | 'goal' | 'event';
    itemId: string;
    itemTitle: string;
    tagIds: string[];
    summary: string;
    metadata?: Record<string, unknown>;
    nowIso?: string;
  }): Promise<void> {
    const entry: HistoryEntry = {
      id: `hist_${crypto.randomUUID()}`,
      activityType: params.activityType,
      itemType: params.itemType,
      itemId: params.itemId,
      itemTitle: params.itemTitle,
      tagIds: params.tagIds,
      summary: params.summary,
      metadata: params.metadata,
      createdAt: params.nowIso ?? new Date().toISOString(),
    };
    await this.repo.appendHistory(entry);
  }

  // ==================== TASKS ====================

  async createTask(input: CreateTaskInput, now: Date = new Date()): Promise<Task> {
    const title = input.title?.trim();
    if (!title) throw new HttpError(400, 'O título da tarefa é obrigatório.');
    if (input.dueDate && !isValidDateStr(input.dueDate)) {
      throw new HttpError(400, 'Data de vencimento inválida.');
    }
    if (input.dueTime && !isValidTimeStr(input.dueTime)) {
      throw new HttpError(400, 'Horário de vencimento inválido.');
    }
    if (input.recurrence) {
      const err = validateRecurrence(input.recurrence);
      if (err) throw new HttpError(400, err);
    }
    const reminders = input.reminders ?? [];
    const remErr = validateReminders(reminders);
    if (remErr) throw new HttpError(400, remErr);

    const nowIso = now.toISOString();
    const status: TaskStatus = input.status ?? 'pendente';
    const task: Task = {
      id: `task_${crypto.randomUUID()}`,
      title,
      description: input.description?.trim() || undefined,
      tagIds: input.tagIds ?? [],
      priority: input.priority ?? 'media',
      dueDate: input.recurrence ? input.recurrence.startDate : input.dueDate || undefined,
      dueTime: input.dueTime || undefined,
      status,
      archived: false,
      reminders,
      recurrence: input.recurrence ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: status === 'concluida' ? nowIso : null,
      version: 1,
    };

    await this.repo.putTask(task);
    await this.logHistory({
      activityType: 'task_created',
      itemType: 'task',
      itemId: task.id,
      itemTitle: task.title,
      tagIds: task.tagIds,
      summary: task.recurrence
        ? `Tarefa recorrente criada (${formatRecurrenceSummaryPT(task.recurrence)})`
        : 'Tarefa criada',
      nowIso,
    });

    const prefs = await this.ensurePreferences(nowIso);
    await this.reminderService.syncTaskReminders(task, [], prefs, now);
    return task;
  }

  async updateTask(id: string, input: UpdateTaskInput, now: Date = new Date()): Promise<{ task: Task; occurrence?: TaskOccurrence }> {
    const existing = await this.repo.getTask(id);
    if (!existing) throw new HttpError(404, 'Tarefa não encontrada.');

    const nowIso = now.toISOString();
    const prefs = await this.ensurePreferences(nowIso);

    // Handle recurring single-occurrence edit ("Alterar apenas esta ocorrência")
    if (existing.recurrence && input.scope === 'this_occurrence' && input.occurrenceDate) {
      const occ = await this.upsertOccurrence(
        existing.id,
        input.occurrenceDate,
        {
          overrideTitle: input.title?.trim() ?? undefined,
          overrideDescription: input.description !== undefined ? input.description.trim() : undefined,
          overrideTagIds: input.tagIds,
          overridePriority: input.priority,
          overrideDueDate: input.dueDate,
          overrideDueTime: input.dueTime,
          overrideReminders: input.reminders,
        },
        now,
      );
      return { task: existing, occurrence: occ };
    }

    // Validate fields
    if (input.title !== undefined && !input.title.trim()) {
      throw new HttpError(400, 'O título da tarefa é obrigatório.');
    }
    if (input.dueDate !== undefined && input.dueDate !== '' && !isValidDateStr(input.dueDate)) {
      throw new HttpError(400, 'Data de vencimento inválida.');
    }
    if (input.dueTime !== undefined && input.dueTime !== '' && !isValidTimeStr(input.dueTime)) {
      throw new HttpError(400, 'Horário de vencimento inválido.');
    }
    if (input.recurrence) {
      const err = validateRecurrence(input.recurrence);
      if (err) throw new HttpError(400, err);
    }
    if (input.reminders) {
      const remErr = validateReminders(input.reminders);
      if (remErr) throw new HttpError(400, remErr);
    }

    // If editing "this_and_future" on a recurring task, preserve past completed/ignored occurrence snapshots
    // by freezing their current title/metadata onto TaskOccurrence records if not already set,
    // and updating the series rule / task fields going forward.
    if (existing.recurrence && input.scope === 'this_and_future' && input.occurrenceDate) {
      const pastOccs = await this.repo.listOccurrencesByTask(existing.id);
      for (const occ of pastOccs) {
        if (occ.occurrenceDate < input.occurrenceDate && !occ.overrideTitle) {
          occ.overrideTitle = existing.title;
          occ.overrideTagIds = existing.tagIds;
          occ.overridePriority = existing.priority;
          occ.overrideDueTime = existing.dueTime;
          occ.updatedAt = nowIso;
          occ.version += 1;
          await this.repo.putOccurrence(occ);
        }
      }
    }

    const nextStatus = input.status ?? existing.status;
    let completedAt = existing.completedAt ?? null;
    if (nextStatus === 'concluida' && existing.status !== 'concluida') {
      completedAt = nowIso;
    } else if (nextStatus !== 'concluida' && existing.status === 'concluida') {
      completedAt = null;
    }

    const nextRecurrence =
      input.recurrence === undefined ? existing.recurrence : input.recurrence;

    const updated: Task = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      description:
        input.description !== undefined ? input.description.trim() || undefined : existing.description,
      tagIds: input.tagIds ?? existing.tagIds,
      priority: input.priority ?? existing.priority,
      dueDate:
        input.dueDate !== undefined
          ? input.dueDate || undefined
          : nextRecurrence
            ? nextRecurrence.startDate
            : existing.dueDate,
      dueTime: input.dueTime !== undefined ? input.dueTime || undefined : existing.dueTime,
      status: nextStatus,
      archived: input.archived ?? existing.archived,
      reminders: input.reminders ?? existing.reminders,
      recurrence: nextRecurrence,
      completedAt,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    await this.repo.putTask(updated, input.version ?? existing.version);

    // Log relevant history transitions
    if (existing.status !== updated.status) {
      if (updated.status === 'concluida') {
        await this.logHistory({
          activityType: 'task_completed',
          itemType: 'task',
          itemId: updated.id,
          itemTitle: updated.title,
          tagIds: updated.tagIds,
          summary: 'Tarefa concluída',
          nowIso,
        });
      } else if (existing.status === 'concluida') {
        await this.logHistory({
          activityType: 'task_reopened',
          itemType: 'task',
          itemId: updated.id,
          itemTitle: updated.title,
          tagIds: updated.tagIds,
          summary: 'Tarefa reaberta',
          nowIso,
        });
      } else if (updated.status === 'cancelada') {
        await this.logHistory({
          activityType: 'task_cancelled',
          itemType: 'task',
          itemId: updated.id,
          itemTitle: updated.title,
          tagIds: updated.tagIds,
          summary: 'Tarefa cancelada',
          nowIso,
        });
      }
    }

    if (!existing.archived && updated.archived) {
      await this.logHistory({
        activityType: 'task_archived',
        itemType: 'task',
        itemId: updated.id,
        itemTitle: updated.title,
        tagIds: updated.tagIds,
        summary: 'Tarefa arquivada',
        nowIso,
      });
    }

    if (existing.dueDate !== updated.dueDate) {
      await this.logHistory({
        activityType: 'task_deadline_changed',
        itemType: 'task',
        itemId: updated.id,
        itemTitle: updated.title,
        tagIds: updated.tagIds,
        summary: `Prazo alterado de ${formatDateBR(existing.dueDate)} para ${formatDateBR(updated.dueDate)}`,
        metadata: { previousDueDate: existing.dueDate ?? null, newDueDate: updated.dueDate ?? null },
        nowIso,
      });
    }

    const taskOccs = await this.repo.listOccurrencesByTask(updated.id);
    await this.reminderService.syncTaskReminders(updated, taskOccs, prefs, now);
    return { task: updated };
  }

  async upsertOccurrence(
    taskId: string,
    occurrenceDate: string,
    input: UpdateOccurrenceInput,
    now: Date = new Date(),
  ): Promise<TaskOccurrence> {
    const task = await this.repo.getTask(taskId);
    if (!task) throw new HttpError(404, 'Tarefa recorrente não encontrada.');
    if (!isValidDateStr(occurrenceDate)) {
      throw new HttpError(400, 'Data da ocorrência inválida.');
    }
    if (input.overrideDueDate && !isValidDateStr(input.overrideDueDate)) {
      throw new HttpError(400, 'Data personalizada da ocorrência inválida.');
    }
    if (input.overrideDueTime && !isValidTimeStr(input.overrideDueTime)) {
      throw new HttpError(400, 'Horário personalizado da ocorrência inválido.');
    }
    if (input.overrideReminders) {
      const remErr = validateReminders(input.overrideReminders);
      if (remErr) throw new HttpError(400, remErr);
    }

    const nowIso = now.toISOString();
    const existing = await this.repo.getOccurrence(taskId, occurrenceDate);
    const prevStatus: OccurrenceStatus = existing?.status ?? 'pendente';
    const nextStatus: OccurrenceStatus = input.status ?? prevStatus;

    let completedAt = existing?.completedAt ?? null;
    let ignoredAt = existing?.ignoredAt ?? null;
    if (nextStatus === 'concluida' && prevStatus !== 'concluida') {
      completedAt = nowIso;
      ignoredAt = null;
    } else if (nextStatus === 'ignorada' && prevStatus !== 'ignorada') {
      ignoredAt = nowIso;
      completedAt = null;
    } else if (nextStatus === 'pendente' || nextStatus === 'em_andamento') {
      completedAt = null;
      ignoredAt = null;
    }

    const occ: TaskOccurrence = existing
      ? {
          ...existing,
          overrideTitle: input.overrideTitle ?? existing.overrideTitle,
          overrideDescription:
            input.overrideDescription !== undefined
              ? input.overrideDescription
              : existing.overrideDescription,
          overrideTagIds: input.overrideTagIds ?? existing.overrideTagIds,
          overridePriority: input.overridePriority ?? existing.overridePriority,
          overrideDueDate: input.overrideDueDate ?? existing.overrideDueDate,
          overrideDueTime: input.overrideDueTime ?? existing.overrideDueTime,
          overrideReminders: input.overrideReminders ?? existing.overrideReminders,
          status: nextStatus,
          completedAt,
          ignoredAt,
          updatedAt: nowIso,
          version: existing.version + 1,
        }
      : {
          id: `occ_${taskId}_${occurrenceDate}`,
          taskId,
          occurrenceDate,
          overrideTitle: input.overrideTitle,
          overrideDescription: input.overrideDescription,
          overrideTagIds: input.overrideTagIds,
          overridePriority: input.overridePriority,
          overrideDueDate: input.overrideDueDate,
          overrideDueTime: input.overrideDueTime,
          overrideReminders: input.overrideReminders,
          status: nextStatus,
          completedAt,
          ignoredAt,
          createdAt: nowIso,
          updatedAt: nowIso,
          version: 1,
        };

    await this.repo.putOccurrence(occ, existing ? input.version ?? existing.version : undefined);

    const title = occ.overrideTitle ?? task.title;
    const tagIds = occ.overrideTagIds ?? task.tagIds;

    if (prevStatus !== nextStatus) {
      if (nextStatus === 'concluida') {
        await this.logHistory({
          activityType: 'occurrence_completed',
          itemType: 'task',
          itemId: task.id,
          itemTitle: title,
          tagIds,
          summary: `Ocorrência de ${formatDateBR(occurrenceDate)} concluída`,
          metadata: { occurrenceDate },
          nowIso,
        });
      } else if (nextStatus === 'ignorada') {
        await this.logHistory({
          activityType: 'occurrence_ignored',
          itemType: 'task',
          itemId: task.id,
          itemTitle: title,
          tagIds,
          summary: `Ocorrência de ${formatDateBR(occurrenceDate)} ignorada`,
          metadata: { occurrenceDate },
          nowIso,
        });
      } else if (prevStatus === 'concluida' || prevStatus === 'ignorada') {
        await this.logHistory({
          activityType: 'occurrence_reopened',
          itemType: 'task',
          itemId: task.id,
          itemTitle: title,
          tagIds,
          summary: `Ocorrência de ${formatDateBR(occurrenceDate)} reaberta`,
          metadata: { occurrenceDate },
          nowIso,
        });
      }
    }

    const prefs = await this.ensurePreferences(nowIso);
    const taskOccs = await this.repo.listOccurrencesByTask(task.id);
    await this.reminderService.syncTaskReminders(task, taskOccs, prefs, now);

    return occ;
  }

  async deleteTask(id: string, now: Date = new Date()): Promise<void> {
    const existing = await this.repo.getTask(id);
    if (!existing) throw new HttpError(404, 'Tarefa não encontrada.');

    const nowIso = now.toISOString();
    await this.reminderService.cancelJobsForItem('task', id, undefined, nowIso);
    await this.repo.deleteTask(id);
    await this.logHistory({
      activityType: 'task_deleted',
      itemType: 'task',
      itemId: existing.id,
      itemTitle: existing.title,
      tagIds: existing.tagIds,
      summary: 'Tarefa excluída (histórico preservado)',
      nowIso,
    });
  }

  // ==================== GOALS ====================

  async createGoal(input: CreateGoalInput, now: Date = new Date()): Promise<Goal> {
    const title = input.title?.trim();
    if (!title) throw new HttpError(400, 'O título da meta é obrigatório.');
    const dateErr = validateGoalDates(input.startDate, input.deadline);
    if (dateErr) throw new HttpError(400, dateErr);

    const progress = input.progress ?? 0;
    const progErr = validateProgress(progress);
    if (progErr) throw new HttpError(400, progErr);

    const reminders = input.reminders ?? [];
    const remErr = validateReminders(reminders);
    if (remErr) throw new HttpError(400, remErr);

    const nowIso = now.toISOString();
    const isComplete = progress >= 100 || input.status === 'concluida';
    const finalProgress = isComplete ? 100 : progress;
    const finalStatus: GoalStatus = isComplete
      ? 'concluida'
      : input.status ?? (finalProgress > 0 ? 'em_andamento' : 'nao_iniciada');

    const goal: Goal = {
      id: `goal_${crypto.randomUUID()}`,
      title,
      description: input.description?.trim() || undefined,
      tagIds: input.tagIds ?? [],
      startDate: input.startDate,
      deadline: input.deadline,
      progress: finalProgress,
      status: finalStatus,
      notes: input.notes?.trim() || undefined,
      reminders,
      progressHistory:
        finalProgress > 0
          ? [
              {
                id: `gp_${crypto.randomUUID()}`,
                goalId: '',
                date: nowIso,
                previousProgress: 0,
                newProgress: finalProgress,
                note: 'Progresso inicial',
              },
            ]
          : [],
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: isComplete ? nowIso : null,
      version: 1,
    };
    if (goal.progressHistory.length > 0) {
      goal.progressHistory[0].goalId = goal.id;
    }

    await this.repo.putGoal(goal);
    await this.logHistory({
      activityType: 'goal_created',
      itemType: 'goal',
      itemId: goal.id,
      itemTitle: goal.title,
      tagIds: goal.tagIds,
      summary: `Meta criada com prazo até ${formatDateBR(goal.deadline)}`,
      nowIso,
    });

    const prefs = await this.ensurePreferences(nowIso);
    await this.reminderService.syncGoalReminders(goal, prefs, now);
    return goal;
  }

  async updateGoal(id: string, input: UpdateGoalInput, now: Date = new Date()): Promise<Goal> {
    const existing = await this.repo.getGoal(id);
    if (!existing) throw new HttpError(404, 'Meta não encontrada.');

    if (input.title !== undefined && !input.title.trim()) {
      throw new HttpError(400, 'O título da meta é obrigatório.');
    }
    const nextStart = input.startDate ?? existing.startDate;
    const nextDeadline = input.deadline ?? existing.deadline;
    const dateErr = validateGoalDates(nextStart, nextDeadline);
    if (dateErr) throw new HttpError(400, dateErr);

    if (input.progress !== undefined) {
      const progErr = validateProgress(input.progress);
      if (progErr) throw new HttpError(400, progErr);
    }
    if (input.reminders) {
      const remErr = validateReminders(input.reminders);
      if (remErr) throw new HttpError(400, remErr);
    }

    const nowIso = now.toISOString();
    const nextProgress = input.progress ?? existing.progress;
    const autoCompleted = nextProgress >= 100;
    const nextStatus: GoalStatus = autoCompleted
      ? 'concluida'
      : input.status ?? existing.status;

    const progressHistory = [...existing.progressHistory];
    if (nextProgress !== existing.progress) {
      progressHistory.unshift({
        id: `gp_${crypto.randomUUID()}`,
        goalId: existing.id,
        date: nowIso,
        previousProgress: existing.progress,
        newProgress: nextProgress,
        note: input.notes?.trim() || undefined,
      });
    }

    const updated: Goal = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      description:
        input.description !== undefined ? input.description.trim() || undefined : existing.description,
      tagIds: input.tagIds ?? existing.tagIds,
      startDate: nextStart,
      deadline: nextDeadline,
      progress: nextProgress,
      status: nextStatus,
      notes: input.notes !== undefined ? input.notes.trim() || undefined : existing.notes,
      reminders: input.reminders ?? existing.reminders,
      progressHistory,
      completedAt:
        nextStatus === 'concluida' ? existing.completedAt ?? nowIso : null,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    await this.repo.putGoal(updated, input.version ?? existing.version);

    if (existing.deadline !== updated.deadline) {
      await this.logHistory({
        activityType: 'goal_deadline_changed',
        itemType: 'goal',
        itemId: updated.id,
        itemTitle: updated.title,
        tagIds: updated.tagIds,
        summary: `Prazo da meta alterado de ${formatDateBR(existing.deadline)} para ${formatDateBR(updated.deadline)}`,
        nowIso,
      });
    }
    if (existing.progress !== updated.progress) {
      await this.logHistory({
        activityType: 'goal_progress_updated',
        itemType: 'goal',
        itemId: updated.id,
        itemTitle: updated.title,
        tagIds: updated.tagIds,
        summary: `Progresso atualizado de ${existing.progress}% para ${updated.progress}%`,
        nowIso,
      });
    }
    if (existing.status !== 'concluida' && updated.status === 'concluida') {
      await this.logHistory({
        activityType: 'goal_completed',
        itemType: 'goal',
        itemId: updated.id,
        itemTitle: updated.title,
        tagIds: updated.tagIds,
        summary: 'Meta concluída (100%)',
        nowIso,
      });
    }

    const prefs = await this.ensurePreferences(nowIso);
    await this.reminderService.syncGoalReminders(updated, prefs, now);
    return updated;
  }

  async updateGoalProgress(
    id: string,
    input: UpdateGoalProgressInput,
    now: Date = new Date(),
  ): Promise<Goal> {
    const existing = await this.repo.getGoal(id);
    if (!existing) throw new HttpError(404, 'Meta não encontrada.');

    const progErr = validateProgress(input.progress);
    if (progErr) throw new HttpError(400, progErr);

    const nowIso = now.toISOString();
    const entry: GoalProgressEntry = {
      id: `gp_${crypto.randomUUID()}`,
      goalId: existing.id,
      date: nowIso,
      previousProgress: existing.progress,
      newProgress: input.progress,
      note: input.note?.trim() || undefined,
    };

    const isCompleted = input.progress >= 100;
    const nextStatus: GoalStatus = isCompleted
      ? 'concluida'
      : input.progress > 0 && existing.status === 'nao_iniciada'
        ? 'em_andamento'
        : existing.status === 'concluida'
          ? 'em_andamento'
          : existing.status;

    const updated: Goal = {
      ...existing,
      progress: input.progress,
      status: nextStatus,
      notes: input.note?.trim() || existing.notes,
      progressHistory: [entry, ...existing.progressHistory],
      completedAt: isCompleted ? existing.completedAt ?? nowIso : null,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    await this.repo.putGoal(updated, input.version ?? existing.version);

    await this.logHistory({
      activityType: 'goal_progress_updated',
      itemType: 'goal',
      itemId: updated.id,
      itemTitle: updated.title,
      tagIds: updated.tagIds,
      summary: `Progresso atualizado de ${existing.progress}% para ${updated.progress}%${entry.note ? ` — ${entry.note}` : ''}`,
      metadata: { previousProgress: existing.progress, newProgress: updated.progress },
      nowIso,
    });

    if (existing.status !== 'concluida' && updated.status === 'concluida') {
      await this.logHistory({
        activityType: 'goal_completed',
        itemType: 'goal',
        itemId: updated.id,
        itemTitle: updated.title,
        tagIds: updated.tagIds,
        summary: 'Meta concluída automaticamente ao atingir 100%',
        nowIso,
      });
    }

    const prefs = await this.ensurePreferences(nowIso);
    await this.reminderService.syncGoalReminders(updated, prefs, now);
    return updated;
  }

  async deleteGoal(id: string, now: Date = new Date()): Promise<void> {
    const existing = await this.repo.getGoal(id);
    if (!existing) throw new HttpError(404, 'Meta não encontrada.');
    const nowIso = now.toISOString();
    await this.reminderService.cancelJobsForItem('goal', id, undefined, nowIso);
    await this.repo.deleteGoal(id);
    await this.logHistory({
      activityType: 'goal_deleted',
      itemType: 'goal',
      itemId: existing.id,
      itemTitle: existing.title,
      tagIds: existing.tagIds,
      summary: 'Meta excluída',
      nowIso,
    });
  }

  // ==================== EVENTS ====================

  async createEvent(input: CreateEventInput, now: Date = new Date()): Promise<CalendarEvent> {
    const title = input.title?.trim();
    if (!title) throw new HttpError(400, 'O título do evento é obrigatório.');
    const allDay = input.allDay ?? (!input.startTime && !input.endTime);
    const dateErr = validateEventDates(
      input.startDate,
      input.endDate,
      allDay,
      input.startTime,
      input.endTime,
    );
    if (dateErr) throw new HttpError(400, dateErr);

    const reminders = input.reminders ?? [];
    const remErr = validateReminders(reminders);
    if (remErr) throw new HttpError(400, remErr);

    const nowIso = now.toISOString();
    const event: CalendarEvent = {
      id: `evt_${crypto.randomUUID()}`,
      title,
      description: input.description?.trim() || undefined,
      startDate: input.startDate,
      endDate: input.endDate,
      startTime: allDay ? undefined : input.startTime || undefined,
      endTime: allDay ? undefined : input.endTime || undefined,
      allDay,
      color: input.color || '#2563eb',
      tagIds: input.tagIds ?? [],
      reminders,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
    };

    await this.repo.putEvent(event);
    await this.logHistory({
      activityType: 'event_created',
      itemType: 'event',
      itemId: event.id,
      itemTitle: event.title,
      tagIds: event.tagIds,
      summary:
        event.startDate === event.endDate
          ? `Evento criado para ${formatDateBR(event.startDate)}`
          : `Evento criado de ${formatDateBR(event.startDate)} até ${formatDateBR(event.endDate)}`,
      nowIso,
    });

    const prefs = await this.ensurePreferences(nowIso);
    await this.reminderService.syncEventReminders(event, prefs, now);
    return event;
  }

  async updateEvent(id: string, input: UpdateEventInput, now: Date = new Date()): Promise<CalendarEvent> {
    const existing = await this.repo.getEvent(id);
    if (!existing) throw new HttpError(404, 'Evento não encontrado.');

    if (input.title !== undefined && !input.title.trim()) {
      throw new HttpError(400, 'O título do evento é obrigatório.');
    }
    const allDay = input.allDay ?? existing.allDay;
    const startDate = input.startDate ?? existing.startDate;
    const endDate = input.endDate ?? existing.endDate;
    const startTime = allDay ? undefined : input.startTime ?? existing.startTime;
    const endTime = allDay ? undefined : input.endTime ?? existing.endTime;

    const dateErr = validateEventDates(startDate, endDate, allDay, startTime, endTime);
    if (dateErr) throw new HttpError(400, dateErr);

    if (input.reminders) {
      const remErr = validateReminders(input.reminders);
      if (remErr) throw new HttpError(400, remErr);
    }

    const nowIso = now.toISOString();
    const updated: CalendarEvent = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      description:
        input.description !== undefined ? input.description.trim() || undefined : existing.description,
      startDate,
      endDate,
      startTime,
      endTime,
      allDay,
      color: input.color ?? existing.color,
      tagIds: input.tagIds ?? existing.tagIds,
      reminders: input.reminders ?? existing.reminders,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    await this.repo.putEvent(updated, input.version ?? existing.version);
    await this.logHistory({
      activityType: 'event_updated',
      itemType: 'event',
      itemId: updated.id,
      itemTitle: updated.title,
      tagIds: updated.tagIds,
      summary: `Evento atualizado (${formatDateBR(updated.startDate)} até ${formatDateBR(updated.endDate)})`,
      nowIso,
    });

    const prefs = await this.ensurePreferences(nowIso);
    await this.reminderService.syncEventReminders(updated, prefs, now);
    return updated;
  }

  async deleteEvent(id: string, now: Date = new Date()): Promise<void> {
    const existing = await this.repo.getEvent(id);
    if (!existing) throw new HttpError(404, 'Evento não encontrado.');
    const nowIso = now.toISOString();
    await this.reminderService.cancelJobsForItem('event', id, undefined, nowIso);
    await this.repo.deleteEvent(id);
    await this.logHistory({
      activityType: 'event_deleted',
      itemType: 'event',
      itemId: existing.id,
      itemTitle: existing.title,
      tagIds: existing.tagIds,
      summary: 'Evento excluído',
      nowIso,
    });
  }

  // ==================== TAGS ====================

  async createTag(name: string, color: string): Promise<Tag> {
    const trimmed = name?.trim();
    if (!trimmed) throw new HttpError(400, 'O nome da etiqueta é obrigatório.');
    const nowIso = new Date().toISOString();
    const tag: Tag = {
      id: `tag_${crypto.randomUUID()}`,
      name: trimmed,
      color: color || '#2563eb',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
    };
    return this.repo.putTag(tag);
  }

  async updateTag(id: string, input: { name?: string; color?: string; version?: number }): Promise<Tag> {
    const existing = await this.repo.getTag(id);
    if (!existing) throw new HttpError(404, 'Etiqueta não encontrada.');
    if (input.name !== undefined && !input.name.trim()) {
      throw new HttpError(400, 'O nome da etiqueta é obrigatório.');
    }
    const updated: Tag = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      color: input.color ?? existing.color,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    };
    return this.repo.putTag(updated, input.version ?? existing.version);
  }

  async deleteTag(id: string): Promise<void> {
    const existing = await this.repo.getTag(id);
    if (!existing) throw new HttpError(404, 'Etiqueta não encontrada.');
    await this.repo.deleteTag(id);
  }

  // ==================== PREFERENCES & REPORTS ====================

  async updatePreferences(
    input: Partial<UserPreferences>,
    now: Date = new Date(),
  ): Promise<UserPreferences> {
    const nowIso = now.toISOString();
    const existing = await this.ensurePreferences(nowIso);

    if (input.timezone && !isValidTimeZone(input.timezone)) {
      throw new HttpError(400, 'Fuso horário inválido.');
    }
    if (input.defaultReminderTime && !isValidTimeStr(input.defaultReminderTime)) {
      throw new HttpError(400, 'Horário padrão de lembrete inválido.');
    }
    if (input.weeklyReport?.time && !isValidTimeStr(input.weeklyReport.time)) {
      throw new HttpError(400, 'Horário do relatório semanal inválido.');
    }

    const updated: UserPreferences = {
      ...existing,
      theme: input.theme ?? existing.theme,
      timezone: input.timezone ?? existing.timezone,
      recipientEmail: input.recipientEmail?.trim() || existing.recipientEmail,
      remindersEnabled: input.remindersEnabled ?? existing.remindersEnabled,
      defaultReminderTime: input.defaultReminderTime ?? existing.defaultReminderTime,
      weeklyReport: {
        ...existing.weeklyReport,
        ...(input.weeklyReport ?? {}),
      },
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    await this.repo.putPreferences(updated, input.version ?? existing.version);

    // Re-sync reminders if timezone or reminder settings changed
    if (
      existing.timezone !== updated.timezone ||
      existing.remindersEnabled !== updated.remindersEnabled ||
      existing.defaultReminderTime !== updated.defaultReminderTime
    ) {
      const [tasks, occs, goals, events] = await Promise.all([
        this.repo.listTasks(),
        this.repo.listOccurrences(),
        this.repo.listGoals(),
        this.repo.listEvents(),
      ]);
      for (const task of tasks) {
        await this.reminderService.syncTaskReminders(
          task,
          occs.filter((o) => o.taskId === task.id),
          updated,
          now,
        );
      }
      for (const goal of goals) {
        await this.reminderService.syncGoalReminders(goal, updated, now);
      }
      for (const evt of events) {
        await this.reminderService.syncEventReminders(evt, updated, now);
      }
    }

    return updated;
  }

  async sendTestWeeklyReport(now: Date = new Date()): Promise<{ messageId: string }> {
    const prefs = await this.ensurePreferences(now.toISOString());
    const res = await this.weeklyReportService.sendReport(prefs, { isTest: true, now });
    return { messageId: res.messageId };
  }

  // ==================== CONTENTS ====================

  async createContent(input: CreateContentInput, now: Date = new Date()): Promise<ContentItem> {
    const title = (input.title || '').trim();
    if (!title) throw new HttpError(400, 'Informe o título do conteúdo.');

    const kind: ContentKind =
      input.kind === 'filme' || input.kind === 'serie' || input.kind === 'outro'
        ? input.kind
        : 'filme';
    const status: ContentStatus =
      input.status === 'pendente' || input.status === 'assistindo' || input.status === 'concluido'
        ? input.status
        : 'pendente';

    const nowIso = now.toISOString();
    const item: ContentItem = {
      id: `cnt_${crypto.randomUUID()}`,
      title,
      kind,
      status,
      platform: input.platform?.trim() || undefined,
      progressNote: input.progressNote?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: status === 'concluido' ? nowIso : null,
      version: 1,
    };

    await this.repo.putContent(item);
    return item;
  }

  async updateContent(
    id: string,
    input: UpdateContentInput,
    now: Date = new Date(),
  ): Promise<ContentItem> {
    const existing = await this.repo.getContent(id);
    if (!existing) throw new HttpError(404, 'Conteúdo não encontrado.');

    const title = input.title !== undefined ? input.title.trim() : existing.title;
    if (!title) throw new HttpError(400, 'O título do conteúdo não pode ficar vazio.');

    const kind: ContentKind =
      input.kind === 'filme' || input.kind === 'serie' || input.kind === 'outro'
        ? input.kind
        : existing.kind;
    const status: ContentStatus =
      input.status === 'pendente' || input.status === 'assistindo' || input.status === 'concluido'
        ? input.status
        : existing.status;

    const nowIso = now.toISOString();
    const completedAt =
      status === 'concluido'
        ? existing.status === 'concluido'
          ? existing.completedAt ?? nowIso
          : nowIso
        : null;

    const updated: ContentItem = {
      ...existing,
      title,
      kind,
      status,
      platform: input.platform !== undefined ? input.platform.trim() || undefined : existing.platform,
      progressNote:
        input.progressNote !== undefined
          ? input.progressNote.trim() || undefined
          : existing.progressNote,
      notes: input.notes !== undefined ? input.notes.trim() || undefined : existing.notes,
      updatedAt: nowIso,
      completedAt,
      version: existing.version + 1,
    };

    await this.repo.putContent(updated, input.version);
    return updated;
  }

  async deleteContent(id: string): Promise<void> {
    const existing = await this.repo.getContent(id);
    if (!existing) throw new HttpError(404, 'Conteúdo não encontrado.');
    await this.repo.deleteContent(id);
  }

  // ==================== EXPORTS ====================

  async exportJson(): Promise<string> {
    const data = await this.getBootstrap();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        ...data,
      },
      null,
      2,
    );
  }

  async exportTasksCsv(): Promise<string> {
    const [tasks, tags] = await Promise.all([this.repo.listTasks(), this.repo.listTags()]);
    const tagMap = new Map(tags.map((t) => [t.id, t.name]));

    const escapeCsv = (val: unknown): string => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const header = [
      'ID',
      'Título',
      'Descrição',
      'Etiquetas',
      'Prioridade',
      'Status',
      'Data de vencimento',
      'Horário',
      'Recorrência',
      'Arquivada',
      'Criada em',
      'Concluída em',
    ];

    const rows = tasks.map((t) => [
      t.id,
      t.title,
      t.description ?? '',
      t.tagIds.map((id) => tagMap.get(id) ?? id).join('; '),
      t.priority,
      t.status,
      t.dueDate ? formatDateBR(t.dueDate) : '',
      t.dueTime ?? '',
      formatRecurrenceSummaryPT(t.recurrence),
      t.archived ? 'Sim' : 'Não',
      t.createdAt,
      t.completedAt ?? '',
    ]);

    // UTF-8 BOM for pt-BR accents in Excel
    return '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  }
}

export { addDays };
