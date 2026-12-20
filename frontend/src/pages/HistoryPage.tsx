import { useMemo, useState } from 'react';
import { Edit3, RotateCcw } from 'lucide-react';
import {
  HistoryActivityType,
  HistoryEntry,
  Task,
  TaskDisplayItem,
  TaskOccurrence,
  formatDateTimeBR,
  getZonedParts,
} from '@organization-app/shared';
import { TagPill } from '../components/StatusBadge';
import { TaskFormModal } from '../components/TaskFormModal';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

const ACTIVITY_LABELS: Record<HistoryActivityType, string> = {
  task_created: 'Tarefa criada',
  task_completed: 'Tarefa concluída',
  task_reopened: 'Tarefa reaberta',
  task_deadline_changed: 'Prazo de tarefa alterado',
  task_archived: 'Tarefa arquivada',
  task_cancelled: 'Tarefa cancelada',
  task_deleted: 'Tarefa excluída',
  occurrence_completed: 'Ocorrência recorrente concluída',
  occurrence_ignored: 'Ocorrência recorrente ignorada',
  occurrence_reopened: 'Ocorrência recorrente reaberta',
  goal_created: 'Meta criada',
  goal_progress_updated: 'Progresso de meta atualizado',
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
  const [activityFilter, setActivityFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [editingItem, setEditingItem] = useState<TaskDisplayItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const tags = data?.tags ?? [];
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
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

  const filtered = useMemo(() => {
    return (data?.history ?? []).filter((entry) => {
      if (activityFilter !== 'all' && entry.activityType !== activityFilter) return false;
      if (tagFilter !== 'all' && !entry.tagIds.includes(tagFilter)) return false;
      const entryDate = getZonedParts(new Date(entry.createdAt), timezone).dateStr;
      if (dateFrom && entryDate < dateFrom) return false;
      if (dateTo && entryDate > dateTo) return false;
      return true;
    });
  }, [data?.history, activityFilter, tagFilter, dateFrom, dateTo, timezone]);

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
        'Ocorrência reaberta com sucesso!',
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
      'Tarefa reaberta com sucesso!',
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Histórico
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Linha do tempo preservada de tarefas, ocorrências recorrentes, metas e eventos.
        </p>
      </div>

      {/* Filters */}
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-4">
        <select
          value={activityFilter}
          onChange={(e) => setActivityFilter(e.target.value)}
          className="input-field"
          aria-label="Filtrar por tipo de atividade"
        >
          <option value="all">Todos os tipos de atividade</option>
          {(Object.entries(ACTIVITY_LABELS) as Array<[HistoryActivityType, string]>).map(
            ([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ),
          )}
        </select>

        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="input-field"
          aria-label="Filtrar por etiqueta"
        >
          <option value="all">Todas as etiquetas</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="input-field"
          aria-label="Data inicial"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="input-field"
          aria-label="Data final"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Nenhum registro encontrado no histórico para os filtros selecionados.
        </div>
      ) : (
        <ol className="relative ml-3 space-y-4 border-l border-slate-200 dark:border-slate-800">
          {filtered.map((entry) => {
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
              <li key={entry.id} className="ml-5">
                <span className="absolute -left-2 mt-1.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 dark:border-slate-950" />
                <div className="card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {ACTIVITY_LABELS[entry.activityType]}
                    </span>
                    <time className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDateTimeBR(entry.createdAt, timezone)}
                    </time>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                    {entry.itemTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {entry.summary}
                  </p>

                  {entry.tagIds.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {entry.tagIds.map((id) => {
                        const tag = tagMap.get(id);
                        return tag ? <TagPill key={id} tag={tag} /> : null;
                      })}
                    </div>
                  )}

                  {linkedTask && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleEditTask(entry, linkedTask)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar tarefa
                      </button>
                      {canReopen && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleReopenTask(entry, linkedTask)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reabrir tarefa
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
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
