import { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  CheckCircle2,
  Circle,
  Edit3,
  Plus,
  Repeat,
  Search,
  Slash,
  Trash2,
} from 'lucide-react';
import {
  Priority,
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
import { PriorityBadge, TagPill, TaskStatusBadge } from '../components/StatusBadge';
import { TaskFormModal } from '../components/TaskFormModal';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

const PRIORITY_RANK: Record<Priority, number> = { alta: 3, media: 2, baixa: 1 };

export function TasksPage() {
  const { data, timezone, runMutation, saving } = useAppData();
  const todayStr = getTodayDateStr(timezone);

  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'single' | 'recurring'>('all');
  const [statusFilter, setStatusFilter] = useState('open');
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'today' | '7d' | '30d' | 'no_due'>('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [withRemindersOnly, setWithRemindersOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'dueDate' | 'createdAt' | 'priority'>('dueDate');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TaskDisplayItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskDisplayItem | null>(null);

  const tags = data?.tags ?? [];
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  const resolvedItems = useMemo(() => {
    if (!data) return [];
    const baseTasks = data.tasks.filter((t) => (showArchived ? t.archived : !t.archived));
    return resolveTaskDisplayItems(
      baseTasks,
      data.occurrences,
      addDays(todayStr, -7),
      addDays(todayStr, 30),
      todayStr,
    );
  }, [data, showArchived, todayStr]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const next7 = addDays(todayStr, 7);
    const next30 = addDays(todayStr, 30);

    return resolvedItems
      .filter((item) => {
        if (q) {
          const hay = `${item.title} ${item.description || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (tagFilter !== 'all' && !item.tagIds.includes(tagFilter)) return false;
        if (typeFilter === 'single' && item.isRecurring) return false;
        if (typeFilter === 'recurring' && !item.isRecurring) return false;
        if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;

        if (statusFilter === 'open') {
          if (item.status !== 'pendente' && item.status !== 'em_andamento') return false;
        } else if (statusFilter !== 'all' && item.status !== statusFilter) {
          return false;
        }

        if (periodFilter === 'today' && item.dueDate !== todayStr) return false;
        if (periodFilter === '7d' && (!item.dueDate || item.dueDate > next7)) return false;
        if (periodFilter === '30d' && (!item.dueDate || item.dueDate > next30)) return false;
        if (periodFilter === 'no_due' && item.dueDate) return false;

        const overdue = isItemOverdue(item.dueDate, item.dueTime, item.status, timezone);
        if (overdueOnly && !overdue) return false;
        if (withRemindersOnly && (!item.reminders || item.reminders.length === 0)) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        }
        if (sortBy === 'createdAt') {
          return b.createdAt.localeCompare(a.createdAt);
        }
        const da = a.dueDate || '9999-12-31';
        const db = b.dueDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        return (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59');
      });
  }, [
    resolvedItems,
    search,
    tagFilter,
    typeFilter,
    priorityFilter,
    statusFilter,
    periodFilter,
    overdueOnly,
    withRemindersOnly,
    sortBy,
    todayStr,
    timezone,
  ]);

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
        <button
          type="button"
          onClick={() => {
            setEditingItem(null);
            setModalOpen(true);
          }}
          className="btn-primary"
        >
          <Plus className="h-4 w-4" />
          Nova tarefa
        </button>
      </div>

      {/* Filters */}
      <div className="card space-y-3 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por título ou descrição..."
              className="input-field pl-9"
              aria-label="Buscar tarefas"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field"
            aria-label="Filtrar por status"
          >
            <option value="open">Abertas (pendentes/em andamento)</option>
            <option value="all">Todos os status</option>
            <option value="pendente">Pendentes</option>
            <option value="em_andamento">Em andamento</option>
            <option value="concluida">Concluídas</option>
            <option value="cancelada">Canceladas</option>
            <option value="ignorada">Ignoradas</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'dueDate' | 'createdAt' | 'priority')}
            className="input-field"
            aria-label="Ordenar por"
          >
            <option value="dueDate">Ordenar: Vencimento</option>
            <option value="priority">Ordenar: Prioridade</option>
            <option value="createdAt">Ordenar: Data de criação</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'single' | 'recurring')}
            className="input-field"
            aria-label="Filtrar por tipo"
          >
            <option value="all">Avulsas e recorrentes</option>
            <option value="single">Apenas avulsas</option>
            <option value="recurring">Apenas recorrentes</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | Priority)}
            className="input-field"
            aria-label="Filtrar por prioridade"
          >
            <option value="all">Todas as prioridades</option>
            <option value="alta">Alta</option>
            <option value="media">Média</option>
            <option value="baixa">Baixa</option>
          </select>

          <select
            value={periodFilter}
            onChange={(e) =>
              setPeriodFilter(e.target.value as 'all' | 'today' | '7d' | '30d' | 'no_due')
            }
            className="input-field"
            aria-label="Filtrar por período"
          >
            <option value="all">Qualquer período</option>
            <option value="today">Vence hoje</option>
            <option value="7d">Próximos 7 dias</option>
            <option value="30d">Próximos 30 dias</option>
            <option value="no_due">Sem prazo</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
            />
            Apenas atrasadas
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={withRemindersOnly}
              onChange={(e) => setWithRemindersOnly(e.target.checked)}
            />
            Com lembretes ativos
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Mostrar arquivadas
          </label>
        </div>
      </div>

      {/* Task list */}
      {filtered.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Nenhuma tarefa encontrada com os filtros selecionados.
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((item) => {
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
                className={`card p-4 transition ${
                  overdue ? 'border-l-4 border-l-red-500' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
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
                      {done ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-semibold ${
                          done
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.title}
                      </p>

                      {item.description && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                          {item.description}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <TaskStatusBadge status={item.status} overdue={overdue} />
                        <PriorityBadge priority={item.priority} />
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

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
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
