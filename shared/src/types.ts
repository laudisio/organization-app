export type Priority = 'baixa' | 'media' | 'alta';

export type TaskStatus = 'pendente' | 'em_andamento' | 'concluida' | 'cancelada';

export type OccurrenceStatus = 'pendente' | 'em_andamento' | 'concluida' | 'ignorada' | 'cancelada';

export type GoalStatus = 'nao_iniciada' | 'em_andamento' | 'concluida' | 'pausada';

export type ContentKind = 'filme' | 'serie' | 'outro';

export type ContentStatus = 'pendente' | 'assistindo' | 'concluido';

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly';

export type MonthlyOverflowStrategy = 'last_valid_day' | 'skip_month';

export type ReminderOffsetType =
  | 'at_time'
  | '15m_before'
  | '1h_before'
  | '1d_before'
  | 'custom';

export type ThemePreference = 'light' | 'dark' | 'system';

export type ItemType = 'task' | 'goal' | 'event';

export interface Tag {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ReminderConfig {
  id: string;
  offsetType: ReminderOffsetType;
  /** Used when offsetType === 'custom' (YYYY-MM-DD) */
  customDate?: string;
  /** Used when offsetType === 'custom' (HH:mm) */
  customTime?: string;
  enabled: boolean;
}

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  /** 0 = Domingo, 1 = Segunda, ..., 6 = Sábado (for weekly) */
  daysOfWeek?: number[];
  /** 1..31 (for monthly) */
  dayOfMonth?: number;
  /** For dayOfMonth 29, 30, or 31 */
  monthlyOverflow?: MonthlyOverflowStrategy;
  /** Inclusive YYYY-MM-DD */
  startDate: string;
  /** Optional inclusive YYYY-MM-DD */
  endDate?: string;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  tagIds: string[];
  priority: Priority;
  /** YYYY-MM-DD */
  dueDate?: string;
  /** HH:mm */
  dueTime?: string;
  status: TaskStatus;
  archived: boolean;
  reminders: ReminderConfig[];
  recurrence?: RecurrenceRule | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  version: number;
}

export interface TaskOccurrence {
  id: string;
  taskId: string;
  /** The scheduled occurrence date YYYY-MM-DD (original series date) */
  occurrenceDate: string;
  /** Optional overrides if "Alterar apenas esta ocorrência" was used */
  overrideTitle?: string;
  overrideDescription?: string;
  overrideTagIds?: string[];
  overridePriority?: Priority;
  overrideDueDate?: string;
  overrideDueTime?: string;
  overrideReminders?: ReminderConfig[];
  status: OccurrenceStatus;
  completedAt?: string | null;
  ignoredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** Resolved view of a single task or a specific recurring occurrence */
export interface TaskDisplayItem {
  id: string;
  taskId: string;
  isRecurring: boolean;
  occurrenceDate?: string;
  title: string;
  description?: string;
  tagIds: string[];
  priority: Priority;
  dueDate?: string;
  dueTime?: string;
  status: OccurrenceStatus;
  archived: boolean;
  reminders: ReminderConfig[];
  recurrence?: RecurrenceRule | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  version: number;
}

export interface GoalProgressEntry {
  id: string;
  goalId: string;
  date: string;
  previousProgress: number;
  newProgress: number;
  note?: string;
}

export interface Goal {
  id: string;
  title: string;
  description?: string;
  tagIds: string[];
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  deadline: string;
  /** 0..100 */
  progress: number;
  status: GoalStatus;
  notes?: string;
  reminders: ReminderConfig[];
  progressHistory: GoalProgressEntry[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  version: number;
}

export interface ContentItem {
  id: string;
  title: string;
  kind: ContentKind;
  status: ContentStatus;
  platform?: string;
  progressNote?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  version: number;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  /** Inclusive YYYY-MM-DD */
  startDate: string;
  /** Inclusive YYYY-MM-DD */
  endDate: string;
  /** HH:mm */
  startTime?: string;
  /** HH:mm */
  endTime?: string;
  allDay: boolean;
  color: string;
  tagIds: string[];
  reminders: ReminderConfig[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

export type HistoryActivityType =
  | 'task_created'
  | 'task_completed'
  | 'task_reopened'
  | 'task_deadline_changed'
  | 'task_archived'
  | 'task_cancelled'
  | 'task_deleted'
  | 'occurrence_completed'
  | 'occurrence_ignored'
  | 'occurrence_reopened'
  | 'goal_created'
  | 'goal_progress_updated'
  | 'goal_deadline_changed'
  | 'goal_completed'
  | 'goal_deleted'
  | 'event_created'
  | 'event_updated'
  | 'event_deleted';

export interface HistoryEntry {
  id: string;
  activityType: HistoryActivityType;
  itemType: ItemType;
  itemId: string;
  itemTitle: string;
  tagIds: string[];
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export type ReminderJobStatus = 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'CANCELLED';

export interface ReminderAttemptLog {
  attemptedAt: string;
  success: boolean;
  error?: string;
  messageId?: string;
}

export interface ReminderJob {
  id: string;
  itemType: ItemType;
  itemId: string;
  occurrenceDate?: string;
  reminderConfigId: string;
  itemTitle: string;
  itemStatus: string;
  relevantDateLabel: string;
  scheduledAtUtc: string;
  status: ReminderJobStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAtUtc?: string;
  sentAtUtc?: string;
  lastError?: string;
  logs: ReminderAttemptLog[];
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyReportSettings {
  enabled: boolean;
  /** 0 = Domingo, 1 = Segunda, ..., 5 = Sexta, 6 = Sábado */
  dayOfWeek: number;
  /** HH:mm in user's configured timezone */
  time: string;
  lastSentAt?: string | null;
  lastSentWeekKey?: string | null;
  /** Snapshot of goal progress at last report for evolution delta */
  lastGoalProgressSnapshot?: Record<string, number>;
}

export interface UserPreferences {
  id: 'preferences';
  theme: ThemePreference;
  timezone: string;
  recipientEmail: string;
  remindersEnabled: boolean;
  defaultReminderTime: string; // HH:mm used when an item has dueDate without dueTime
  weeklyReport: WeeklyReportSettings;
  updatedAt: string;
  version: number;
}

export interface BootstrapPayload {
  tasks: Task[];
  occurrences: TaskOccurrence[];
  goals: Goal[];
  contents?: ContentItem[];
  events: CalendarEvent[];
  tags: Tag[];
  history: HistoryEntry[];
  preferences: UserPreferences;
  reminderJobs: ReminderJob[];
}

export type RecurringEditScope = 'this_occurrence' | 'this_and_future';

export const DEFAULT_TAGS: Array<{ name: string; color: string }> = [
  { name: 'Trabalho', color: '#2563eb' },
  { name: 'Pessoal', color: '#7c3aed' },
  { name: 'Estudo', color: '#0891b2' },
  { name: 'Saúde', color: '#16a34a' },
  { name: 'Finanças', color: '#d97706' },
  { name: 'Viagem', color: '#e11d48' },
];

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
