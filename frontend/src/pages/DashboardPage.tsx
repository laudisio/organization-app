import { useMemo } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Circle,
  Repeat,
  Target,
} from 'lucide-react';
import {
  TaskDisplayItem,
  addDays,
  computeGoalMetrics,
  formatDateBR,
  formatOverdueDurationPT,
  formatTaskDueBR,
  getTodayDateStr,
  isItemOverdue,
  resolveTaskDisplayItems,
} from '@organization-app/shared';
import { NavSection } from '../components/Layout';
import { PriorityBadge, TagPill, TaskStatusBadge } from '../components/StatusBadge';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

export function DashboardPage({
  onNavigate,
}: {
  onNavigate: (section: NavSection) => void;
}) {
  const { data, timezone, runMutation } = useAppData();
  const todayStr = getTodayDateStr(timezone);
  const next7Str = addDays(todayStr, 7);

  const tagMap = useMemo(() => new Map((data?.tags ?? []).map((t) => [t.id, t])), [data?.tags]);

  const resolvedTasks = useMemo(() => {
    if (!data) return [];
    const activeTasks = data.tasks.filter((t) => !t.archived);
    return resolveTaskDisplayItems(activeTasks, data.occurrences, todayStr, next7Str, todayStr);
  }, [data, todayStr, next7Str]);

  const overdueTasks = useMemo(
    () =>
      resolvedTasks
        .filter((i) => isItemOverdue(i.dueDate, i.dueTime, i.status, timezone))
        .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    [resolvedTasks, timezone],
  );

  const todayTasks = useMemo(
    () =>
      resolvedTasks.filter(
        (i) =>
          i.dueDate === todayStr &&
          i.status !== 'cancelada' &&
          i.status !== 'ignorada' &&
          !isItemOverdue(i.dueDate, i.dueTime, i.status, timezone),
      ),
    [resolvedTasks, todayStr, timezone],
  );

  const completedCount = useMemo(
    () => resolvedTasks.filter((i) => i.status === 'concluida').length,
    [resolvedTasks],
  );
  const pendingCount = useMemo(
    () =>
      resolvedTasks.filter((i) => i.status === 'pendente' || i.status === 'em_andamento').length,
    [resolvedTasks],
  );

  const upcomingEvents = useMemo(
    () =>
      (data?.events ?? [])
        .filter((e) => e.endDate >= todayStr && e.startDate <= next7Str)
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [data?.events, todayStr, next7Str],
  );

  const activeGoals = useMemo(
    () =>
      (data?.goals ?? [])
        .filter((g) => g.status !== 'concluida')
        .map((g) => ({ goal: g, metrics: computeGoalMetrics(g, timezone) }))
        .sort((a, b) => a.goal.deadline.localeCompare(b.goal.deadline)),
    [data?.goals, timezone],
  );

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

  const pendingTodayCount = todayTasks.filter((t) => t.status !== 'concluida').length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Painel do Dia
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Hoje é {formatDateBR(todayStr)} · Fuso horário: {timezone}
        </p>
      </div>

      {/* Helpful contextual messages */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="card border-l-4 border-l-blue-600 p-4">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {pendingTodayCount === 0
              ? 'Você não tem tarefas pendentes para hoje.'
              : pendingTodayCount === 1
                ? 'Você tem 1 tarefa para hoje.'
                : `Você tem ${pendingTodayCount} tarefas para hoje.`}
          </p>
        </div>

        <div
          className={`card border-l-4 p-4 ${
            overdueTasks.length > 0 ? 'border-l-red-600' : 'border-l-emerald-600'
          }`}
        >
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {overdueTasks.length === 0
              ? 'Nenhuma tarefa atrasada.'
              : overdueTasks.length === 1
                ? '1 tarefa está atrasada.'
                : `${overdueTasks.length} tarefas estão atrasadas.`}
          </p>
        </div>

        <div className="card border-l-4 border-l-violet-600 p-4">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {activeGoals.length === 0
              ? 'Nenhuma meta ativa no momento.'
              : activeGoals[0].metrics.overdueDays > 0
                ? `A meta "${activeGoals[0].goal.title}" está atrasada há ${activeGoals[0].metrics.overdueDays} dia(s).`
                : `Faltam ${activeGoals[0].metrics.remainingDays} dias para concluir "${activeGoals[0].goal.title}".`}
          </p>
        </div>
      </div>

      {/* Counters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Concluídas</span>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {completedCount}
          </p>
        </div>
        <div className="card p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Pendentes</span>
          <p className="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">{pendingCount}</p>
        </div>
        <div className="card p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Atrasadas</span>
          <p className="mt-1 text-2xl font-bold text-red-600 dark:text-red-400">
            {overdueTasks.length}
          </p>
        </div>
        <div className="card p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Metas ativas</span>
          <p className="mt-1 text-2xl font-bold text-violet-600 dark:text-violet-400">
            {activeGoals.length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Overdue Tasks */}
        {overdueTasks.length > 0 && (
          <section className="card p-5 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-semibold text-red-700 dark:text-red-400">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Tarefas atrasadas ({overdueTasks.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('tarefas')}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Ver todas
              </button>
            </div>
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {overdueTasks.map((item) => {
                const lateLabel = item.dueDate
                  ? formatOverdueDurationPT(item.dueDate, item.dueTime, timezone)
                  : null;
                return (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(item)}
                        className="mt-0.5 text-slate-400 transition hover:text-emerald-600"
                        aria-label={`Concluir ${item.title}`}
                      >
                        <Circle className="h-5 w-5" />
                      </button>
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <TaskStatusBadge status={item.status} overdue />
                          <PriorityBadge priority={item.priority} />
                          {item.isRecurring && (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                              <Repeat className="h-3 w-3" /> Recorrente
                            </span>
                          )}
                          <span className="text-xs text-red-600 dark:text-red-400">
                            {formatTaskDueBR(item.dueDate, item.dueTime)}
                            {lateLabel ? ` · ${lateLabel}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Today's Tasks */}
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Tarefas de hoje ({todayTasks.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('tarefas')}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Gerenciar
            </button>
          </div>

          {todayTasks.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nenhuma tarefa agendada especificamente para hoje.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {todayTasks.map((item) => {
                const done = item.status === 'concluida';
                return (
                  <li key={item.id} className="flex items-start gap-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(item)}
                      className={`mt-0.5 transition ${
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
                        className={`text-sm font-medium ${
                          done
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <TaskStatusBadge status={item.status} />
                        {item.dueTime && (
                          <span className="text-xs text-slate-500">às {item.dueTime}</span>
                        )}
                        {item.tagIds.map((id) => {
                          const tag = tagMap.get(id);
                          return tag ? <TagPill key={id} tag={tag} /> : null;
                        })}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Upcoming Events */}
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
              <Calendar className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Próximos compromissos (7 dias)
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('calendario')}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Ver calendário
            </button>
          </div>

          {upcomingEvents.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nenhum compromisso nos próximos 7 dias.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {upcomingEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                >
                  <span
                    className="h-8 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: ev.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {ev.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {ev.startDate === ev.endDate
                        ? formatTaskDueBR(ev.startDate, ev.allDay ? undefined : ev.startTime)
                        : `${formatDateBR(ev.startDate)} até ${formatDateBR(ev.endDate)}`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Goals near deadline */}
        <section className="card p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
              <Target className="h-4 w-4 text-violet-600" aria-hidden="true" />
              Metas em andamento
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('metas')}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Ver metas
            </button>
          </div>

          {activeGoals.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nenhuma meta ativa cadastrada.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {activeGoals.slice(0, 4).map(({ goal, metrics }) => (
                <div
                  key={goal.id}
                  className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {goal.title}
                    </h4>
                    <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
                      {goal.progress}%
                    </span>
                  </div>
                  <div
                    className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                    role="progressbar"
                    aria-valuenow={goal.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Progresso de ${goal.title}`}
                  >
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${goal.progress}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Prazo: {formatDateBR(goal.deadline)} ·{' '}
                    {metrics.isOverdue
                      ? `Atrasada há ${metrics.overdueDays} dia(s)`
                      : `Faltam ${metrics.remainingDays} dia(s)`}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
