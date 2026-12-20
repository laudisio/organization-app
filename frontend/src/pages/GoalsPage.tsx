import { useMemo, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  Search,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Goal,
  computeGoalMetrics,
  formatDateBR,
  formatDateTimeBR,
} from '@organization-app/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GoalFormModal, GoalProgressModal } from '../components/GoalFormModal';
import { GoalStatusBadge, TagPill } from '../components/StatusBadge';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

export function GoalsPage() {
  const { data, timezone, runMutation, saving } = useAppData();
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [progressTarget, setProgressTarget] = useState<Goal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const tags = data?.tags ?? [];
  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.goals ?? [])
      .map((goal) => ({ goal, metrics: computeGoalMetrics(goal, timezone) }))
      .filter(({ goal, metrics }) => {
        if (q) {
          const hay = `${goal.title} ${goal.description || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (tagFilter !== 'all' && !goal.tagIds.includes(tagFilter)) return false;
        if (statusFilter !== 'all' && goal.status !== statusFilter) return false;
        if (overdueOnly && !metrics.isOverdue) return false;
        return true;
      })
      .sort((a, b) => a.goal.deadline.localeCompare(b.goal.deadline));
  }, [data?.goals, search, tagFilter, statusFilter, overdueOnly, timezone]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await runMutation(
      () => api.deleteGoal(deleteTarget.id),
      'Meta excluída.',
    );
    if (res !== null) setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Metas
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Acompanhe progresso percentual, prazos e histórico de evolução.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingGoal(null);
            setFormOpen(true);
          }}
          className="btn-primary"
        >
          <Plus className="h-4 w-4" />
          Nova meta
        </button>
      </div>

      {/* Filters */}
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar metas..."
            className="input-field pl-9"
          />
        </div>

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
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field"
          aria-label="Filtrar por status"
        >
          <option value="all">Todos os status</option>
          <option value="nao_iniciada">Não iniciada</option>
          <option value="em_andamento">Em andamento</option>
          <option value="pausada">Pausada</option>
          <option value="concluida">Concluída</option>
        </select>

        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-4">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
          />
          Mostrar apenas metas atrasadas
        </label>
      </div>

      {/* Goal cards */}
      {filtered.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Nenhuma meta encontrada.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map(({ goal, metrics }) => {
            const isExpanded = expandedId === goal.id;
            return (
              <article
                key={goal.id}
                className={`card flex flex-col justify-between p-5 ${
                  metrics.isOverdue ? 'border-l-4 border-l-red-500' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {goal.title}
                      </h3>
                      {goal.description && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                          {goal.description}
                        </p>
                      )}
                    </div>
                    <span className="text-xl font-bold text-blue-600 dark:text-blue-400">
                      {goal.progress}%
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <GoalStatusBadge status={goal.status} />
                    {goal.reminders.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                        <Bell className="h-3 w-3" /> {goal.reminders.length} lembrete(s)
                      </span>
                    )}
                    {goal.tagIds.map((id) => {
                      const tag = tagMap.get(id);
                      return tag ? <TagPill key={id} tag={tag} /> : null;
                    })}
                  </div>

                  {/* Progress bar */}
                  <div
                    className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                    role="progressbar"
                    aria-valuenow={goal.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Progresso de ${goal.title}`}
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        goal.status === 'concluida' ? 'bg-emerald-600' : 'bg-blue-600'
                      }`}
                      style={{ width: `${goal.progress}%` }}
                    />
                  </div>

                  {/* Metrics */}
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <div>
                      <strong>Início:</strong> {formatDateBR(goal.startDate)}
                    </div>
                    <div>
                      <strong>Prazo:</strong> {formatDateBR(goal.deadline)}
                    </div>
                    <div>
                      <strong>Transcorrido:</strong> {metrics.elapsedDays} dia(s)
                    </div>
                    <div
                      className={
                        metrics.isOverdue ? 'font-semibold text-red-600 dark:text-red-400' : ''
                      }
                    >
                      {goal.status === 'concluida'
                        ? 'Concluída'
                        : metrics.isOverdue
                          ? `Atrasada há ${metrics.overdueDays} dia(s)`
                          : `Faltam ${metrics.remainingDays} dia(s)`}
                    </div>
                    <div className="col-span-2">
                      <strong>Última atualização:</strong>{' '}
                      {formatDateTimeBR(goal.updatedAt, timezone)}
                    </div>
                  </div>

                  {/* Linear Pace Indicator */}
                  <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      Ritmo: {metrics.paceLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {metrics.paceDisclaimer}
                    </p>
                  </div>

                  {goal.notes && (
                    <p className="mt-2.5 text-xs italic text-slate-600 dark:text-slate-400">
                      “{goal.notes}”
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setProgressTarget(goal)}
                      className="btn-primary py-1.5 text-xs"
                    >
                      <TrendingUp className="h-3.5 w-3.5" />
                      Atualizar progresso
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : goal.id)}
                        className="btn-secondary py-1.5 text-xs"
                      >
                        Histórico ({goal.progressHistory.length})
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoal(goal);
                          setFormOpen(true);
                        }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                        aria-label={`Editar meta ${goal.title}`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(goal)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        aria-label={`Excluir meta ${goal.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                      {goal.progressHistory.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          Nenhuma atualização de progresso registrada ainda.
                        </p>
                      ) : (
                        goal.progressHistory.map((h) => (
                          <div
                            key={h.id}
                            className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/50"
                          >
                            <div className="flex items-center justify-between font-medium text-slate-800 dark:text-slate-200">
                              <span>
                                {h.previousProgress}% → {h.newProgress}%
                              </span>
                              <span className="text-slate-500">
                                {formatDateTimeBR(h.date, timezone)}
                              </span>
                            </div>
                            {h.note && (
                              <p className="mt-1 text-slate-600 dark:text-slate-400">{h.note}</p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <GoalFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingGoal={editingGoal}
        tags={tags}
      />

      <GoalProgressModal goal={progressTarget} onClose={() => setProgressTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir meta"
        message={`Deseja excluir a meta "${deleteTarget?.title}"?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={saving}
      />
    </div>
  );
}
