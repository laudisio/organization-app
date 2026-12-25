import fs from 'node:fs';
import path from 'node:path';
import {
  CalendarEvent,
  ContentItem,
  Goal,
  HistoryEntry,
  ReminderJob,
  Tag,
  Task,
  TaskOccurrence,
  UserPreferences,
} from '@organization-app/shared';
import { HttpError } from '../auth.js';
import { OrganizationRepository } from './repository.js';

interface MemoryStoreShape {
  tasks: Record<string, Task>;
  occurrences: Record<string, TaskOccurrence>;
  goals: Record<string, Goal>;
  contents: Record<string, ContentItem>;
  events: Record<string, CalendarEvent>;
  tags: Record<string, Tag>;
  history: HistoryEntry[];
  preferences: UserPreferences | null;
  reminderJobs: Record<string, ReminderJob>;
}

function emptyStore(): MemoryStoreShape {
  return {
    tasks: {},
    occurrences: {},
    goals: {},
    contents: {},
    events: {},
    tags: {},
    history: [],
    preferences: null,
    reminderJobs: {},
  };
}

export class MemoryRepository implements OrganizationRepository {
  private store: MemoryStoreShape;

  constructor(private readonly persistFilePath?: string) {
    this.store = emptyStore();
    if (persistFilePath && fs.existsSync(persistFilePath)) {
      try {
        const raw = fs.readFileSync(persistFilePath, 'utf-8');
        this.store = { ...emptyStore(), ...JSON.parse(raw) };
      } catch {
        this.store = emptyStore();
      }
    }
  }

  private flush(): void {
    if (!this.persistFilePath) return;
    const dir = path.dirname(this.persistFilePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(this.persistFilePath, JSON.stringify(this.store, null, 2), 'utf-8');
  }

  private checkVersion(existing: { version: number } | undefined | null, expectedVersion?: number): void {
    if (expectedVersion === undefined) return;
    if (!existing || existing.version !== expectedVersion) {
      throw new HttpError(
        409,
        'Este registro foi alterado em outro dispositivo. Recarregue os dados antes de salvar novamente.',
        'VERSION_CONFLICT',
      );
    }
  }

  // Tasks
  async listTasks(): Promise<Task[]> {
    return Object.values(this.store.tasks).map((t) => structuredClone(t));
  }
  async getTask(id: string): Promise<Task | null> {
    return this.store.tasks[id] ? structuredClone(this.store.tasks[id]) : null;
  }
  async putTask(task: Task, expectedVersion?: number): Promise<Task> {
    this.checkVersion(this.store.tasks[task.id], expectedVersion);
    this.store.tasks[task.id] = structuredClone(task);
    this.flush();
    return structuredClone(task);
  }
  async deleteTask(id: string): Promise<void> {
    delete this.store.tasks[id];
    this.flush();
  }

  // Occurrences
  async listOccurrences(): Promise<TaskOccurrence[]> {
    return Object.values(this.store.occurrences).map((o) => structuredClone(o));
  }
  async listOccurrencesByTask(taskId: string): Promise<TaskOccurrence[]> {
    return Object.values(this.store.occurrences)
      .filter((o) => o.taskId === taskId)
      .map((o) => structuredClone(o));
  }
  async getOccurrence(taskId: string, occurrenceDate: string): Promise<TaskOccurrence | null> {
    const key = `${taskId}#${occurrenceDate}`;
    return this.store.occurrences[key] ? structuredClone(this.store.occurrences[key]) : null;
  }
  async putOccurrence(occ: TaskOccurrence, expectedVersion?: number): Promise<TaskOccurrence> {
    const key = `${occ.taskId}#${occ.occurrenceDate}`;
    this.checkVersion(this.store.occurrences[key], expectedVersion);
    this.store.occurrences[key] = structuredClone(occ);
    this.flush();
    return structuredClone(occ);
  }
  async deleteOccurrence(taskId: string, occurrenceDate: string): Promise<void> {
    delete this.store.occurrences[`${taskId}#${occurrenceDate}`];
    this.flush();
  }

  // Goals
  async listGoals(): Promise<Goal[]> {
    return Object.values(this.store.goals).map((g) => structuredClone(g));
  }
  async getGoal(id: string): Promise<Goal | null> {
    return this.store.goals[id] ? structuredClone(this.store.goals[id]) : null;
  }
  async putGoal(goal: Goal, expectedVersion?: number): Promise<Goal> {
    this.checkVersion(this.store.goals[goal.id], expectedVersion);
    this.store.goals[goal.id] = structuredClone(goal);
    this.flush();
    return structuredClone(goal);
  }
  async deleteGoal(id: string): Promise<void> {
    delete this.store.goals[id];
    this.flush();
  }

  // Contents
  async listContents(): Promise<ContentItem[]> {
    return Object.values(this.store.contents).map((c) => structuredClone(c));
  }
  async getContent(id: string): Promise<ContentItem | null> {
    return this.store.contents[id] ? structuredClone(this.store.contents[id]) : null;
  }
  async putContent(item: ContentItem, expectedVersion?: number): Promise<ContentItem> {
    this.checkVersion(this.store.contents[item.id], expectedVersion);
    this.store.contents[item.id] = structuredClone(item);
    this.flush();
    return structuredClone(item);
  }
  async deleteContent(id: string): Promise<void> {
    delete this.store.contents[id];
    this.flush();
  }

  // Events
  async listEvents(): Promise<CalendarEvent[]> {
    return Object.values(this.store.events).map((e) => structuredClone(e));
  }
  async getEvent(id: string): Promise<CalendarEvent | null> {
    return this.store.events[id] ? structuredClone(this.store.events[id]) : null;
  }
  async putEvent(event: CalendarEvent, expectedVersion?: number): Promise<CalendarEvent> {
    this.checkVersion(this.store.events[event.id], expectedVersion);
    this.store.events[event.id] = structuredClone(event);
    this.flush();
    return structuredClone(event);
  }
  async deleteEvent(id: string): Promise<void> {
    delete this.store.events[id];
    this.flush();
  }

  // Tags
  async listTags(): Promise<Tag[]> {
    return Object.values(this.store.tags).map((t) => structuredClone(t));
  }
  async getTag(id: string): Promise<Tag | null> {
    return this.store.tags[id] ? structuredClone(this.store.tags[id]) : null;
  }
  async putTag(tag: Tag, expectedVersion?: number): Promise<Tag> {
    this.checkVersion(this.store.tags[tag.id], expectedVersion);
    this.store.tags[tag.id] = structuredClone(tag);
    this.flush();
    return structuredClone(tag);
  }
  async deleteTag(id: string): Promise<void> {
    delete this.store.tags[id];
    this.flush();
  }

  // History
  async listHistory(): Promise<HistoryEntry[]> {
    return [...this.store.history]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((h) => structuredClone(h));
  }
  async appendHistory(entry: HistoryEntry): Promise<HistoryEntry> {
    this.store.history.push(structuredClone(entry));
    this.flush();
    return structuredClone(entry);
  }

  // Preferences
  async getPreferences(): Promise<UserPreferences | null> {
    return this.store.preferences ? structuredClone(this.store.preferences) : null;
  }
  async putPreferences(prefs: UserPreferences, expectedVersion?: number): Promise<UserPreferences> {
    this.checkVersion(this.store.preferences, expectedVersion);
    this.store.preferences = structuredClone(prefs);
    this.flush();
    return structuredClone(prefs);
  }

  // Reminder Jobs
  async listReminderJobs(): Promise<ReminderJob[]> {
    return Object.values(this.store.reminderJobs)
      .sort((a, b) => a.scheduledAtUtc.localeCompare(b.scheduledAtUtc))
      .map((j) => structuredClone(j));
  }

  async listDuePendingReminderJobs(nowIso: string): Promise<ReminderJob[]> {
    return Object.values(this.store.reminderJobs)
      .filter((j) => {
        if (j.status !== 'PENDING') return false;
        const due = j.nextAttemptAtUtc || j.scheduledAtUtc;
        return due <= nowIso;
      })
      .map((j) => structuredClone(j));
  }

  async listReminderJobsByItem(itemType: string, itemId: string): Promise<ReminderJob[]> {
    return Object.values(this.store.reminderJobs)
      .filter((j) => j.itemType === itemType && j.itemId === itemId)
      .map((j) => structuredClone(j));
  }

  async putReminderJob(job: ReminderJob): Promise<ReminderJob> {
    this.store.reminderJobs[job.id] = structuredClone(job);
    this.flush();
    return structuredClone(job);
  }

  async claimReminderJobForSending(jobId: string, nowIso: string): Promise<boolean> {
    const existing = this.store.reminderJobs[jobId];
    if (!existing || existing.status !== 'PENDING') {
      return false;
    }
    existing.status = 'SENDING';
    existing.updatedAt = nowIso;
    this.flush();
    return true;
  }
}
