import { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  CheckCircle2,
  Circle,
  Edit3,
  Plus,
  Repeat,
  Slash,
  Trash2,
} from 'lucide-react';
import {
  TaskDisplayItem,
  addDays,
  formatOpenAgePT,
  formatOverdueDurationPT,
  formatRecurrenceSummaryPT,
  formatTaskDueBR,
  getTodayDateStr,
  isItemOverdue,
  resolveTaskDisplayItems,
} from '@organization-app/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TagPill, TaskStatusBadge } from '../components/StatusBadge';
import { TaskFormModal } from '../components/TaskFormModal';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

export function TasksPage() {
  const { data, timezone, runMutation, saving } = useAppData();
  const todayStr = getTodayDateStr(timezone);

  const [viewMode, setViewMode] = useState<'pending' | 'completed'>('pending');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TaskDisplayItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskDisplayItem | null>(null);

  const tags = data?.tags ?? [];
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  const resolvedItems = useMemo(() => {
    if (!data) return [];
    const baseTasks = data.tasks.filter((t) => !t.archived);
    return resolveTaskDisplayItems(
      baseTasks,
      data.occurrences,
      addDays(todayStr, -7),
      addDays(todayStr, 30),
      todayStr,
    );
  }, [data, todayStr]);

  const pendingItems = useMemo(() => {
    return resolvedItems
      .filter((item) => item.status === 'pendente' || item.status === 'em_andamento')
      .sort((a, b) => {
        const da = a.dueDate || '9999-12-31';
        const db = b.dueDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        return (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59');
      });
  }, [resolvedItems]);

  const completedItems = useMemo(() => {
    return resolvedItems
      .filter((item) => item.status === 'concluida')
      .sort((a, b) => (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt));
  }, [resolvedItems]);

  const displayedItems = viewMode === 'pending' ? pendingItems : completedItems;

  const handleToggleComplete = async (item: TaskDisplayItem) => {
    const nextStatus = item.status === 'concluida' ? 'pendente' : 'concluida';
    if (item.isRecurring && item.occurrenceDate) {
      await runMutation(
        () => api.updateOccurrence(item.taskId, item.occurrenceDate!, { status: nextStatus }),
        nextStatus === 'concluida' ? 'Ocorrência concluída!' : 'Ocorrência reaberta.',
      );
    } else {
      await runMutation(
        () => api.updateTask(item.taskId, { status: nextStatus, version: item.version }),
        nextStatus === 'concluida' ? 'Tarefa concluída!' : 'Tarefa reaberta.',
      );
    }
  };

  const handleIgnoreOccurrence = async (item: TaskDisplayItem) => {
    if (!item.isRecurring || !item.occurrenceDate) return;
    await runMutation(
      () => api.updateOccurrence(item.taskId, item.occurrenceDate!, { status: 'ignorada' }),
      'Ocorrência marcada como ignorada.',
    );
  };

  const handleArchiveToggle = async (item: TaskDisplayItem) => {
    const baseTask = data?.tasks.find((t) => t.id === item.taskId);
    if (!baseTask) return;
    await runMutation(
      () =>
        api.updateTask(baseTask.id, {
          archived: !baseTask.archived,
          version: baseTask.version,
        }),
      baseTask.archived ? 'Tarefa desarquivada.' : 'Tarefa arquivada.',
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await runMutation(
      () => api.deleteTask(deleteTarget.taskId),
      'Tarefa excluída (histórico preservado).',
    );
    if (res !== null) setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tarefas
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tarefas avulsas e recorrentes com ocorrências independentes.
          </p>
        </div>

        <div className="flex w-full flex-nowrap items-center gap-1.5 sm:w-auto sm:gap-2">
          <button
            type="button"
            onClick={() => setViewMode('pending')}
            className={
              viewMode === 'pending'
                ? 'inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-900 bg-slate-900 px-2.5 py-2 text-xs font-semibold text-white shadow-sm transition sm:flex-none sm:px-3.5 sm:text-sm dark:border-white dark:bg-white dark:text-slate-900'
                : 'btn-secondary flex-1 justify-center whitespace-nowrap px-2.5 py-2 text-xs sm:flex-none sm:px-3.5 sm:text-sm'
            }
          >
            Pendentes ({pendingItems.length})
          </button>

          <button
            type="button"
            onClick={() => setViewMode('completed')}
            className={
              viewMode === 'completed'
                ? 'inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-emerald-600 bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white shadow-sm transition sm:flex-none sm:px-3.5 sm:text-sm'
                : 'btn-secondary flex-1 justify-center whitespace-nowrap px-2.5 py-2 text-xs sm:flex-none sm:px-3.5 sm:text-sm'
            }
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            Concluídas ({completedItems.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setModalOpen(true);
            }}
            className="btn-primary flex-1 justify-center whitespace-nowrap px-2.5 py-2 text-xs sm:flex-none sm:px-3.5 sm:text-sm"
          >
            <Plus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            Nova tarefa
          </button>
        </div>
      </div>

      {/* Task list */}
      {displayedItems.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {viewMode === 'pending'
            ? 'Nenhuma tarefa pendente no momento.'
            : 'Nenhuma tarefa concluída ainda.'}
        </div>
      ) : (
        <ul className="space-y-3.5">
          {displayedItems.map((item) => {
            const overdue = isItemOverdue(item.dueDate, item.dueTime, item.status, timezone);
            const lateLabel =
              overdue && item.dueDate
                ? formatOverdueDurationPT(item.dueDate, item.dueTime, timezone)
                : null;
            const ageLabel = formatOpenAgePT(item.createdAt, timezone);
            const done = item.status === 'concluida';

            return (
              <li
                key={item.id}
                className={`rounded-2xl border-2 bg-white p-5 shadow-md transition hover:shadow-lg dark:bg-slate-900 ${
                  overdue
                    ? 'border-red-300 border-l-4 border-l-red-500 dark:border-red-900/70 dark:border-l-red-500'
                    : done
                      ? 'border-emerald-200 dark:border-emerald-900/60'
                      : 'border-slate-200/90 dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(item)}
                      className={`mt-0.5 shrink-0 transition ${
                        done
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400 hover:text-emerald-600'
                      }`}
                      aria-label={done ? `Reabrir ${item.title}` : `Concluir ${item.title}`}
                    >
                      {done ? <CheckCircle2 className="h-6 w-6" /> : <Circle className="h-6 w-6" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-base font-bold leading-snug ${
                          done
                            ? 'text-slate-500 line-through dark:text-slate-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.title}
                      </p>

                      {item.description && (
                        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                          {item.description}
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <TaskStatusBadge status={item.status} overdue={overdue} />
                        {item.isRecurring && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                            <Repeat className="h-3 w-3" aria-hidden="true" />
                            {formatRecurrenceSummaryPT(item.recurrence)}
                          </span>
                        )}
                        {item.reminders.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                            <Bell className="h-3 w-3" aria-hidden="true" />
                            {item.reminders.length} lembrete(s)
                          </span>
                        )}
                        {item.tagIds.map((id) => {
                          const tag = tagMap.get(id);
                          return tag ? <TagPill key={id} tag={tag} /> : null;
                        })}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>Prazo: {formatTaskDueBR(item.dueDate, item.dueTime)}</span>
                        <span>· {ageLabel}</span>
                        {lateLabel && (
                          <span className="font-semibold text-red-600 dark:text-red-400">
                            · {lateLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {item.isRecurring && overdue && (
                      <button
                        type="button"
                        onClick={() => handleIgnoreOccurrence(item)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800"
                        title="Ignorar esta ocorrência atrasada"
                        aria-label={`Ignorar ocorrência ${item.title}`}
                      >
                        <Slash className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(item);
                        setModalOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                      title="Editar tarefa"
                      aria-label={`Editar ${item.title}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleArchiveToggle(item)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:hover:bg-slate-800"
                      title={item.archived ? 'Desarquivar' : 'Arquivar'}
                      aria-label={item.archived ? `Desarquivar ${item.title}` : `Arquivar ${item.title}`}
                    >
                      <Archive className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      title="Excluir tarefa"
                      aria-label={`Excluir ${item.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Confirmar exclusão"
        message={`Deseja excluir "${deleteTarget?.title}"? Os registros já concluídos continuarão preservados na linha do tempo do Histórico.`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={saving}
      />
    </div>
  );
}
