import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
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

export interface OrganizationRepository {
  // Tasks
  listTasks(): Promise<Task[]>;
  getTask(id: string): Promise<Task | null>;
  putTask(task: Task, expectedVersion?: number): Promise<Task>;
  deleteTask(id: string): Promise<void>;

  // Task Occurrences
  listOccurrences(): Promise<TaskOccurrence[]>;
  listOccurrencesByTask(taskId: string): Promise<TaskOccurrence[]>;
  getOccurrence(taskId: string, occurrenceDate: string): Promise<TaskOccurrence | null>;
  putOccurrence(occ: TaskOccurrence, expectedVersion?: number): Promise<TaskOccurrence>;
  deleteOccurrence(taskId: string, occurrenceDate: string): Promise<void>;

  // Goals
  listGoals(): Promise<Goal[]>;
  getGoal(id: string): Promise<Goal | null>;
  putGoal(goal: Goal, expectedVersion?: number): Promise<Goal>;
  deleteGoal(id: string): Promise<void>;

  // Contents (movies, series, etc.)
  listContents(): Promise<ContentItem[]>;
  getContent(id: string): Promise<ContentItem | null>;
  putContent(item: ContentItem, expectedVersion?: number): Promise<ContentItem>;
  deleteContent(id: string): Promise<void>;

  // Events
  listEvents(): Promise<CalendarEvent[]>;
  getEvent(id: string): Promise<CalendarEvent | null>;
  putEvent(event: CalendarEvent, expectedVersion?: number): Promise<CalendarEvent>;
  deleteEvent(id: string): Promise<void>;

  // Tags
  listTags(): Promise<Tag[]>;
  getTag(id: string): Promise<Tag | null>;
  putTag(tag: Tag, expectedVersion?: number): Promise<Tag>;
  deleteTag(id: string): Promise<void>;

  // History
  listHistory(): Promise<HistoryEntry[]>;
  appendHistory(entry: HistoryEntry): Promise<HistoryEntry>;

  // Preferences
  getPreferences(): Promise<UserPreferences | null>;
  putPreferences(prefs: UserPreferences, expectedVersion?: number): Promise<UserPreferences>;

  // Reminder Jobs
  listReminderJobs(): Promise<ReminderJob[]>;
  listDuePendingReminderJobs(nowIso: string): Promise<ReminderJob[]>;
  listReminderJobsByItem(itemType: string, itemId: string): Promise<ReminderJob[]>;
  putReminderJob(job: ReminderJob): Promise<ReminderJob>;
  /**
   * Atomically transitions a PENDING reminder job to SENDING to prevent duplicate email sends.
   * Returns true if lock acquired, false if already claimed/sent/cancelled.
   */
  claimReminderJobForSending(jobId: string, nowIso: string): Promise<boolean>;
}

interface DynamoRecord<T> {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  entityType: string;
  version?: number;
  data: T;
}

export class DynamoRepository implements OrganizationRepository {
  private readonly doc: DynamoDBDocumentClient;

  constructor(
    private readonly tableName: string,
    region: string,
  ) {
    const client = new DynamoDBClient({ region });
    this.doc = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  private async queryByPk<T>(pk: string): Promise<T[]> {
    const items: T[] = [];
    let lastKey: Record<string, unknown> | undefined;
    do {
      const res = await this.doc.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'PK = :pk',
          ExpressionAttributeValues: { ':pk': pk },
          ExclusiveStartKey: lastKey,
        }),
      );
      for (const raw of res.Items ?? []) {
        items.push((raw as DynamoRecord<T>).data);
      }
      lastKey = res.LastEvaluatedKey;
    } while (lastKey);
    return items;
  }

  private async getByKey<T>(pk: string, sk: string): Promise<T | null> {
    const res = await this.doc.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: pk, SK: sk },
      }),
    );
    if (!res.Item) return null;
    return (res.Item as DynamoRecord<T>).data;
  }

  private async putVersioned<T extends { version: number }>(
    pk: string,
    sk: string,
    entityType: string,
    data: T,
    expectedVersion?: number,
    extra?: { GSI1PK?: string; GSI1SK?: string },
  ): Promise<T> {
    const item: DynamoRecord<T> = {
      PK: pk,
      SK: sk,
      entityType,
      version: data.version,
      data,
      ...extra,
    };

    try {
      if (expectedVersion !== undefined) {
        await this.doc.send(
          new PutCommand({
            TableName: this.tableName,
            Item: item,
            ConditionExpression: 'attribute_exists(PK) AND version = :expected',
            ExpressionAttributeValues: { ':expected': expectedVersion },
          }),
        );
      } else {
        await this.doc.send(
          new PutCommand({
            TableName: this.tableName,
            Item: item,
          }),
        );
      }
      return data;
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') {
        throw new HttpError(
          409,
          'Este registro foi alterado em outro dispositivo. Recarregue os dados antes de salvar novamente.',
          'VERSION_CONFLICT',
        );
      }
      throw err;
    }
  }

  private async deleteByKey(pk: string, sk: string): Promise<void> {
    await this.doc.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: { PK: pk, SK: sk },
      }),
    );
  }

  // Tasks
  listTasks(): Promise<Task[]> {
    return this.queryByPk<Task>('TASK');
  }
  getTask(id: string): Promise<Task | null> {
    return this.getByKey<Task>('TASK', id);
  }
  putTask(task: Task, expectedVersion?: number): Promise<Task> {
    return this.putVersioned('TASK', task.id, 'TASK', task, expectedVersion);
  }
  deleteTask(id: string): Promise<void> {
    return this.deleteByKey('TASK', id);
  }

  // Occurrences
  listOccurrences(): Promise<TaskOccurrence[]> {
    return this.queryByPk<TaskOccurrence>('OCCURRENCE');
  }
  async listOccurrencesByTask(taskId: string): Promise<TaskOccurrence[]> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': 'OCCURRENCE',
          ':prefix': `${taskId}#`,
        },
      }),
    );
    return (res.Items ?? []).map((i) => (i as DynamoRecord<TaskOccurrence>).data);
  }
  getOccurrence(taskId: string, occurrenceDate: string): Promise<TaskOccurrence | null> {
    return this.getByKey<TaskOccurrence>('OCCURRENCE', `${taskId}#${occurrenceDate}`);
  }
  putOccurrence(occ: TaskOccurrence, expectedVersion?: number): Promise<TaskOccurrence> {
    return this.putVersioned(
      'OCCURRENCE',
      `${occ.taskId}#${occ.occurrenceDate}`,
      'OCCURRENCE',
      occ,
      expectedVersion,
    );
  }
  deleteOccurrence(taskId: string, occurrenceDate: string): Promise<void> {
    return this.deleteByKey('OCCURRENCE', `${taskId}#${occurrenceDate}`);
  }

  // Goals
  listGoals(): Promise<Goal[]> {
    return this.queryByPk<Goal>('GOAL');
  }
  getGoal(id: string): Promise<Goal | null> {
    return this.getByKey<Goal>('GOAL', id);
  }
  putGoal(goal: Goal, expectedVersion?: number): Promise<Goal> {
    return this.putVersioned('GOAL', goal.id, 'GOAL', goal, expectedVersion);
  }
  deleteGoal(id: string): Promise<void> {
    return this.deleteByKey('GOAL', id);
  }

  // Contents
  listContents(): Promise<ContentItem[]> {
    return this.queryByPk<ContentItem>('CONTENT');
  }
  getContent(id: string): Promise<ContentItem | null> {
    return this.getByKey<ContentItem>('CONTENT', id);
  }
  putContent(item: ContentItem, expectedVersion?: number): Promise<ContentItem> {
    return this.putVersioned('CONTENT', item.id, 'CONTENT', item, expectedVersion);
  }
  deleteContent(id: string): Promise<void> {
    return this.deleteByKey('CONTENT', id);
  }

  // Events
  listEvents(): Promise<CalendarEvent[]> {
    return this.queryByPk<CalendarEvent>('EVENT');
  }
  getEvent(id: string): Promise<CalendarEvent | null> {
    return this.getByKey<CalendarEvent>('EVENT', id);
  }
  putEvent(event: CalendarEvent, expectedVersion?: number): Promise<CalendarEvent> {
    return this.putVersioned('EVENT', event.id, 'EVENT', event, expectedVersion);
  }
  deleteEvent(id: string): Promise<void> {
    return this.deleteByKey('EVENT', id);
  }

  // Tags
  listTags(): Promise<Tag[]> {
    return this.queryByPk<Tag>('TAG');
  }
  getTag(id: string): Promise<Tag | null> {
    return this.getByKey<Tag>('TAG', id);
  }
  putTag(tag: Tag, expectedVersion?: number): Promise<Tag> {
    return this.putVersioned('TAG', tag.id, 'TAG', tag, expectedVersion);
  }
  deleteTag(id: string): Promise<void> {
    return this.deleteByKey('TAG', id);
  }

  // History
  async listHistory(): Promise<HistoryEntry[]> {
    const entries = await this.queryByPk<HistoryEntry>('HISTORY');
    return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async appendHistory(entry: HistoryEntry): Promise<HistoryEntry> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: 'HISTORY',
          SK: `${entry.createdAt}#${entry.id}`,
          entityType: 'HISTORY',
          data: entry,
        },
      }),
    );
    return entry;
  }

  // Preferences
  getPreferences(): Promise<UserPreferences | null> {
    return this.getByKey<UserPreferences>('PREFERENCES', 'default');
  }
  putPreferences(prefs: UserPreferences, expectedVersion?: number): Promise<UserPreferences> {
    return this.putVersioned('PREFERENCES', 'default', 'PREFERENCES', prefs, expectedVersion);
  }

  // Reminder Jobs
  async listReminderJobs(): Promise<ReminderJob[]> {
    const jobs = await this.queryByPk<ReminderJob>('REMINDER');
    return jobs.sort((a, b) => a.scheduledAtUtc.localeCompare(b.scheduledAtUtc));
  }

  async listDuePendingReminderJobs(nowIso: string): Promise<ReminderJob[]> {
    const res = await this.doc.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk AND GSI1SK <= :cutoff',
        ExpressionAttributeValues: {
          ':pk': 'REMINDER#PENDING',
          ':cutoff': `${nowIso}~`,
        },
      }),
    );
    return (res.Items ?? []).map((i) => (i as DynamoRecord<ReminderJob>).data);
  }

  async listReminderJobsByItem(itemType: string, itemId: string): Promise<ReminderJob[]> {
    const all = await this.listReminderJobs();
    return all.filter((j) => j.itemType === itemType && j.itemId === itemId);
  }

  async putReminderJob(job: ReminderJob): Promise<ReminderJob> {
    const dueTime = job.nextAttemptAtUtc || job.scheduledAtUtc;
    const item: Record<string, unknown> = {
      PK: 'REMINDER',
      SK: job.id,
      entityType: 'REMINDER',
      jobStatus: job.status,
      data: job,
    };
    if (job.status === 'PENDING') {
      item.GSI1PK = 'REMINDER#PENDING';
      item.GSI1SK = `${dueTime}#${job.id}`;
    }
    await this.doc.send(
      new PutCommand({
        TableName: this.tableName,
        Item: item,
      }),
    );
    return job;
  }

  async claimReminderJobForSending(jobId: string, nowIso: string): Promise<boolean> {
    try {
      await this.doc.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: 'REMINDER', SK: jobId },
          UpdateExpression:
            'SET jobStatus = :sending, #data.#status = :sending, #data.updatedAt = :now REMOVE GSI1PK, GSI1SK',
          ConditionExpression: 'jobStatus = :pending',
          ExpressionAttributeNames: {
            '#data': 'data',
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':pending': 'PENDING',
            ':sending': 'SENDING',
            ':now': nowIso,
          },
        }),
      );
      return true;
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') {
        return false;
      }
      throw err;
    }
  }
}
