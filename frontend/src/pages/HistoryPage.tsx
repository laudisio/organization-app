import { useMemo, useState } from 'react';
import { Edit3, RotateCcw } from 'lucide-react';
import {
  HistoryActivityType,
  HistoryEntry,
  Task,
  TaskDisplayItem,
  TaskOccurrence,
  formatDateTimeBR,
} from '@organization-app/shared';
import { TaskFormModal } from '../components/TaskFormModal';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

const ACTIVITY_LABELS: Record<HistoryActivityType, string> = {
  task_created: 'Tarefa criada',
  task_completed: 'Tarefa concluída',
  task_reopened: 'Tarefa reaberta',
  task_deadline_changed: 'Prazo alterado',
  task_archived: 'Tarefa arquivada',
  task_cancelled: 'Tarefa cancelada',
  task_deleted: 'Tarefa excluída',
  occurrence_completed: 'Ocorrência concluída',
  occurrence_ignored: 'Ocorrência ignorada',
  occurrence_reopened: 'Ocorrência reaberta',
  goal_created: 'Meta criada',
  goal_progress_updated: 'Progresso atualizado',
  goal_deadline_changed: 'Prazo de meta alterado',
  goal_completed: 'Meta concluída',
  goal_deleted: 'Meta excluída',
  event_created: 'Evento criado',
  event_updated: 'Evento atualizado',
  event_deleted: 'Evento excluído',
};

function buildDisplayItem(
  task: Task,
  occurrenceDate?: string,
  occurrence?: TaskOccurrence,
): TaskDisplayItem {
  const isRecurring = Boolean(task.recurrence);
  if (isRecurring && occurrenceDate) {
    return {
      id: `${task.id}::${occurrenceDate}`,
      taskId: task.id,
      isRecurring: true,
      occurrenceDate,
      title: occurrence?.overrideTitle ?? task.title,
      description: occurrence?.overrideDescription ?? task.description,
      tagIds: occurrence?.overrideTagIds ?? task.tagIds,
      priority: occurrence?.overridePriority ?? task.priority,
      dueDate: occurrenceDate,
      dueTime: occurrence?.overrideDueTime ?? task.dueTime,
      status: occurrence?.status ?? 'pendente',
      reminders: occurrence?.overrideReminders ?? task.reminders,
      recurrence: task.recurrence,
      archived: task.archived,
      createdAt: task.createdAt,
      updatedAt: occurrence?.updatedAt ?? task.updatedAt,
      completedAt: occurrence?.completedAt,
      version: task.version,
    };
  }
  return {
    id: task.id,
    taskId: task.id,
    isRecurring,
    title: task.title,
    description: task.description,
    tagIds: task.tagIds,
    priority: task.priority,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    status: task.status,
    reminders: task.reminders,
    recurrence: task.recurrence,
    archived: task.archived,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    completedAt: task.completedAt,
    version: task.version,
  };
}

export function HistoryPage() {
  const { data, timezone, runMutation, saving } = useAppData();
  const [editingItem, setEditingItem] = useState<TaskDisplayItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const tags = data?.tags ?? [];
  const entries = data?.history ?? [];

  const taskMap = useMemo(
    () => new Map((data?.tasks ?? []).map((t) => [t.id, t])),
    [data?.tasks],
  );
  const occurrenceMap = useMemo(
    () =>
      new Map(
        (data?.occurrences ?? []).map((o) => [`${o.taskId}::${o.occurrenceDate}`, o]),
      ),
    [data?.occurrences],
  );

  const getOccurrenceDate = (entry: HistoryEntry): string | undefined => {
    const raw = entry.metadata?.occurrenceDate;
    return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
  };

  const handleEditTask = (entry: HistoryEntry, task: Task) => {
    const occurrenceDate = getOccurrenceDate(entry);
    const occ = occurrenceDate ? occurrenceMap.get(`${task.id}::${occurrenceDate}`) : undefined;
    setEditingItem(buildDisplayItem(task, occurrenceDate, occ));
    setModalOpen(true);
  };

  const handleReopenTask = async (entry: HistoryEntry, task: Task) => {
    const occurrenceDate = getOccurrenceDate(entry);
    if (task.recurrence && occurrenceDate) {
      await runMutation(
        () => api.updateOccurrence(task.id, occurrenceDate, { status: 'pendente' }),
        'Ocorrência reaberta!',
      );
      return;
    }
    await runMutation(
      () =>
        api.updateTask(task.id, {
          status: 'pendente',
          archived: false,
          version: task.version,
        }),
      'Tarefa reaberta!',
    );
  };

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        Histórico
      </h2>

      {entries.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Nenhuma atividade registrada ainda.
        </div>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) => {
            const linkedTask = entry.itemType === 'task' ? taskMap.get(entry.itemId) : undefined;
            const occurrenceDate = getOccurrenceDate(entry);
            const linkedOccurrence =
              linkedTask && occurrenceDate
                ? occurrenceMap.get(`${linkedTask.id}::${occurrenceDate}`)
                : undefined;

            const canReopen = linkedTask
              ? linkedTask.recurrence && occurrenceDate
                ? linkedOccurrence?.status === 'concluida' ||
                  linkedOccurrence?.status === 'ignorada'
                : linkedTask.status === 'concluida' ||
                  linkedTask.status === 'cancelada' ||
                  linkedTask.archived
              : false;

            return (
              <li key={entry.id} className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    {ACTIVITY_LABELS[entry.activityType]}
                  </span>
                  <time className="text-xs text-slate-500 dark:text-slate-400">
                    {formatDateTimeBR(entry.createdAt, timezone)}
                  </time>
                </div>

                <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  {entry.itemTitle}
                </p>

                {linkedTask && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleEditTask(entry, linkedTask)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    {canReopen && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleReopenTask(entry, linkedTask)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reabrir
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <TaskFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingItem={editingItem}
        tags={tags}
      />
    </div>
  );
}
