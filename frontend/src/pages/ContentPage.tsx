import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Edit3,
  Film,
  PlayCircle,
  Plus,
  Trash2,
  Tv,
} from 'lucide-react';
import { ContentItem, ContentKind } from '@organization-app/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ContentFormModal } from '../components/ContentFormModal';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

const KIND_LABELS: Record<ContentKind, string> = {
  filme: 'Filme',
  serie: 'Série',
  outro: 'Outro',
};

export function ContentPage() {
  const { data, runMutation, saving } = useAppData();
  const [viewMode, setViewMode] = useState<'pending' | 'completed'>('pending');
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContentItem | null>(null);

  const allItems = data?.contents ?? [];

  const pendingItems = useMemo(
    () =>
      allItems
        .filter((item) => item.status !== 'concluido')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [allItems],
  );

  const completedItems = useMemo(
    () =>
      allItems
        .filter((item) => item.status === 'concluido')
        .sort((a, b) => (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt)),
    [allItems],
  );

  const displayedItems = viewMode === 'pending' ? pendingItems : completedItems;

  const handleToggleComplete = async (item: ContentItem) => {
    const nextStatus = item.status === 'concluido' ? 'pendente' : 'concluido';
    await runMutation(
      () => api.updateContent(item.id, { status: nextStatus, version: item.version }),
      nextStatus === 'concluido' ? 'Marcado como concluído!' : 'Movido para pendentes.',
    );
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await runMutation(
      () => api.deleteContent(deleteTarget.id),
      'Conteúdo excluído.',
    );
    if (res !== null) setDeleteTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Conteúdo
        </h2>

        <div className="flex w-full flex-nowrap items-center gap-1.5 sm:w-auto sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setFormOpen(true);
            }}
            className="btn-primary flex-1 justify-center whitespace-nowrap px-2.5 py-2 text-xs sm:flex-none sm:px-3.5 sm:text-sm"
          >
            <Plus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            Novo item
          </button>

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
            Concluídos ({completedItems.length})
          </button>
        </div>
      </div>

      {displayedItems.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {viewMode === 'pending'
            ? 'Nenhum filme ou série pendente.'
            : 'Nenhum conteúdo concluído ainda.'}
        </div>
      ) : (
        <ul className="space-y-3">
          {displayedItems.map((item) => {
            const done = item.status === 'concluido';
            const watching = item.status === 'assistindo';
            const KindIcon = item.kind === 'serie' ? Tv : Film;

            return (
              <li
                key={item.id}
                className={`rounded-2xl border-2 bg-white p-4 shadow-md transition hover:shadow-lg dark:bg-slate-900 ${
                  done
                    ? 'border-emerald-200 dark:border-emerald-900/60'
                    : watching
                      ? 'border-blue-300 dark:border-blue-800/80'
                      : 'border-slate-200/90 dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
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

                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <KindIcon className="h-3 w-3" aria-hidden="true" />
                          {KIND_LABELS[item.kind]}
                        </span>

                        {watching && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                            <PlayCircle className="h-3 w-3" aria-hidden="true" />
                            Assistindo
                          </span>
                        )}

                        {item.platform && (
                          <span className="inline-flex items-center rounded-md bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                            {item.platform}
                          </span>
                        )}

                        {item.progressNote && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            · {item.progressNote}
                          </span>
                        )}
                      </div>

                      {item.notes && (
                        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                          {item.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(item);
                        setFormOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                      title="Editar"
                      aria-label={`Editar ${item.title}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      title="Excluir"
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

      <ContentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingItem={editingItem}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir conteúdo"
        message={`Deseja excluir "${deleteTarget?.title}"?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={saving}
      />
    </div>
  );
}
