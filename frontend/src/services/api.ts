import {
  BootstrapPayload,
  CalendarEvent,
  ContentItem,
  ContentKind,
  ContentStatus,
  Goal,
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
} from '@organization-app/shared';
import { appConfig } from '../config';
import { getCurrentSession } from './auth';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const session = await getCurrentSession();
  if (!session) {
    throw new ApiError(401, 'Sessão expirada. Faça login novamente.', 'UNAUTHORIZED');
  }

  const res = await fetch(`${appConfig.apiUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.idToken}`,
      ...(init?.headers || {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Erro ${res.status} ao comunicar com o servidor.`;
    let code: string | undefined;
    if (contentType.includes('application/json')) {
      try {
        const body = await res.json();
        if (body.error) message = body.error;
        if (body.code) code = body.code;
      } catch {
        // ignore parse failure
      }
    }
    throw new ApiError(res.status, message, code);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  getBootstrap: () => request<BootstrapPayload>('/bootstrap'),

  // Tasks
  createTask: (body: {
    title: string;
    description?: string;
    tagIds?: string[];
    priority?: Priority;
    dueDate?: string;
    dueTime?: string;
    status?: TaskStatus;
    reminders?: ReminderConfig[];
    recurrence?: RecurrenceRule | null;
  }) =>
    request<Task>('/tasks', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateTask: (
    id: string,
    body: Partial<Task> & { scope?: RecurringEditScope; occurrenceDate?: string },
  ) =>
    request<{ task: Task; occurrence?: TaskOccurrence }>(`/tasks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteTask: (id: string) =>
    request<void>(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  updateOccurrence: (
    taskId: string,
    occurrenceDate: string,
    body: {
      status?: OccurrenceStatus;
      overrideTitle?: string;
      overrideDescription?: string;
      overrideTagIds?: string[];
      overridePriority?: Priority;
      overrideDueDate?: string;
      overrideDueTime?: string;
      overrideReminders?: ReminderConfig[];
      version?: number;
    },
  ) =>
    request<TaskOccurrence>(
      `/tasks/${encodeURIComponent(taskId)}/occurrences/${encodeURIComponent(occurrenceDate)}`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      },
    ),

  // Goals
  createGoal: (body: {
    title: string;
    description?: string;
    tagIds?: string[];
    startDate: string;
    deadline: string;
    progress?: number;
    status?: Goal['status'];
    notes?: string;
    reminders?: ReminderConfig[];
  }) =>
    request<Goal>('/goals', { method: 'POST', body: JSON.stringify(body) }),

  updateGoal: (id: string, body: Partial<Goal>) =>
    request<Goal>(`/goals/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  updateGoalProgress: (
    id: string,
    body: { progress: number; note?: string; version?: number },
  ) =>
    request<Goal>(`/goals/${encodeURIComponent(id)}/progress`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteGoal: (id: string) =>
    request<void>(`/goals/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Contents
  createContent: (body: {
    title: string;
    kind?: ContentKind;
    status?: ContentStatus;
    platform?: string;
    progressNote?: string;
    notes?: string;
  }) =>
    request<ContentItem>('/contents', { method: 'POST', body: JSON.stringify(body) }),

  updateContent: (id: string, body: Partial<ContentItem>) =>
    request<ContentItem>(`/contents/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteContent: (id: string) =>
    request<void>(`/contents/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Events
  createEvent: (body: {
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
  }) =>
    request<CalendarEvent>('/events', { method: 'POST', body: JSON.stringify(body) }),

  updateEvent: (id: string, body: Partial<CalendarEvent>) =>
    request<CalendarEvent>(`/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteEvent: (id: string) =>
    request<void>(`/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Tags
  createTag: (body: { name: string; color: string }) =>
    request<Tag>('/tags', { method: 'POST', body: JSON.stringify(body) }),

  updateTag: (id: string, body: { name?: string; color?: string; version?: number }) =>
    request<Tag>(`/tags/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteTag: (id: string) =>
    request<void>(`/tags/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Preferences & Reports
  updatePreferences: (body: Partial<UserPreferences>) =>
    request<UserPreferences>('/preferences', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  sendTestWeeklyReport: () =>
    request<{ messageId: string }>('/reports/weekly/test', { method: 'POST' }),

  exportJson: () => request<string>('/export/json'),
  exportTasksCsv: () => request<string>('/export/tasks.csv'),
};
