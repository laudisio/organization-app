import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Circle,
  Edit3,
  GripVertical,
  Plus,
  Repeat,
  Slash,
  Trash2,
} from 'lucide-react';
import {
  TaskDisplayItem,
  addDays,
  formatOverdueDurationPT,
  formatRecurrenceSummaryPT,
  formatTaskDueBR,
  getTodayDateStr,
  isItemOverdue,
  resolveTaskDisplayItems,
} from '@organization-app/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TagPill } from '../components/StatusBadge';
import { TaskFormModal } from '../components/TaskFormModal';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

const ORDER_STORAGE_KEY = 'organization-app:task-order-v1';

function loadSavedOrder(): string[] {
  try {
    const raw = localStorage.getItem(ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveOrder(order: string[]) {
  try {
    localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch {
    // ignore storage quota errors
  }
}

function applyCustomOrder(items: TaskDisplayItem[], order: string[]): TaskDisplayItem[] {
  if (order.length === 0) return items;
  const rank = new Map(order.map((id, idx) => [id, idx]));
  return [...items].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

interface MeasuredRect {
  id: string;
  top: number;
  height: number;
}

interface DragState {
  phase: 'dragging' | 'settling';
  itemId: string;
  fromIdx: number;
  targetIdx: number;
  offsetY: number;
  draggedStep: number;
  gap: number;
  startY: number;
  startScrollY: number;
  rects: MeasuredRect[];
}

export function TasksPage({
  initialViewMode = 'pending',
}: {
  initialViewMode?: 'pending' | 'completed';
}) {
  const { data, timezone, runMutation, saving } = useAppData();
  const todayStr = getTodayDateStr(timezone);

  const [viewMode, setViewMode] = useState<'pending' | 'completed'>(initialViewMode);
  const [customOrder, setCustomOrder] = useState<string[]>(loadSavedOrder);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const settleTimerRef = useRef<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TaskDisplayItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskDisplayItem | null>(null);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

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
    const base = resolvedItems
      .filter((item) => item.status === 'pendente' || item.status === 'em_andamento')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return applyCustomOrder(base, customOrder);
  }, [resolvedItems, customOrder]);

  const completedItems = useMemo(() => {
    const base = resolvedItems
      .filter((item) => item.status === 'concluida')
      .sort((a, b) => (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt));
    return applyCustomOrder(base, customOrder);
  }, [resolvedItems, customOrder]);

  const displayedItems = viewMode === 'pending' ? pendingItems : completedItems;

  const commitReorder = (fromIdx: number, targetIdx: number) => {
    if (fromIdx === targetIdx) return;
    const currentIds = displayedItems.map((i) => i.id);
    if (fromIdx < 0 || targetIdx < 0 || fromIdx >= currentIds.length || targetIdx >= currentIds.length) {
      return;
    }

    const reordered = [...currentIds];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(targetIdx, 0, moved);

    // Preserve IDs from the other tab as well
    const otherIds = customOrder.filter((id) => !reordered.includes(id));
    const nextOrder = [...reordered, ...otherIds];
    setCustomOrder(nextOrder);
    saveOrder(nextOrder);
  };

  const handleDragStart = (e: React.PointerEvent<HTMLButtonElement>, itemId: string) => {
    if (!listRef.current || dragState?.phase === 'settling') return;

    const children = Array.from(listRef.current.children) as HTMLElement[];
    const rects: MeasuredRect[] = children.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.dataset.taskId || '',
        top: r.top,
        height: r.height,
      };
    });

    const fromIdx = rects.findIndex((r) => r.id === itemId);
    if (fromIdx === -1) return;

    const gap =
      rects.length > 1 ? Math.max(0, rects[1].top - (rects[0].top + rects[0].height)) : 12;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    setDragState({
      phase: 'dragging',
      itemId,
      fromIdx,
      targetIdx: fromIdx,
      offsetY: 0,
      draggedStep: rects[fromIdx].height + gap,
      gap,
      startY: e.clientY,
      startScrollY: window.scrollY,
      rects,
    });
  };

  const handleDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    setDragState((prev) => {
      if (!prev || prev.phase !== 'dragging') return prev;
      const offsetY = e.clientY - prev.startY + (window.scrollY - prev.startScrollY);
      const fromRect = prev.rects[prev.fromIdx];
      const dragCenterY = fromRect.top + fromRect.height / 2 + offsetY;

      let targetIdx = prev.fromIdx;
      if (offsetY > 0) {
        for (let i = prev.fromIdx + 1; i < prev.rects.length; i++) {
          const r = prev.rects[i];
          if (dragCenterY > r.top + r.height / 2) {
            targetIdx = i;
          } else {
            break;
          }
        }
      } else if (offsetY < 0) {
        for (let i = prev.fromIdx - 1; i >= 0; i--) {
          const r = prev.rects[i];
          if (dragCenterY < r.top + r.height / 2) {
            targetIdx = i;
          } else {
            break;
          }
        }
      }

      return { ...prev, offsetY, targetIdx };
    });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!dragState || dragState.phase !== 'dragging') return;

    let settleOffsetY = 0;
    if (dragState.targetIdx > dragState.fromIdx) {
      for (let k = dragState.fromIdx + 1; k <= dragState.targetIdx; k++) {
        settleOffsetY += dragState.rects[k].height + dragState.gap;
      }
    } else if (dragState.targetIdx < dragState.fromIdx) {
      settleOffsetY = dragState.rects[dragState.targetIdx].top - dragState.rects[dragState.fromIdx].top;
    }

    const { fromIdx, targetIdx } = dragState;
    setDragState({ ...dragState, phase: 'settling', offsetY: settleOffsetY });

    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      commitReorder(fromIdx, targetIdx);
      setDragState(null);
    }, 200);
  };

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
      'Ocorrência ignorada.',
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await runMutation(
      () => api.deleteTask(deleteTarget.taskId),
      'Tarefa excluída.',
    );
    if (res !== null) setDeleteTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Tarefas
        </h2>

        <div className="flex w-full flex-nowrap items-center gap-1.5 sm:w-auto sm:gap-2">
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
        </div>
      </div>

      {displayedItems.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {viewMode === 'pending'
            ? 'Nenhuma tarefa pendente.'
            : 'Nenhuma tarefa concluída.'}
        </div>
      ) : (
        <ul ref={listRef} className={`space-y-3 ${dragState ? 'select-none' : ''}`}>
          {displayedItems.map((item, idx) => {
            const overdue = isItemOverdue(item.dueDate, item.dueTime, item.status, timezone);
            const lateLabel =
              overdue && item.dueDate
                ? formatOverdueDurationPT(item.dueDate, item.dueTime, timezone)
                : null;
            const done = item.status === 'concluida';
            const isDragging = dragState?.itemId === item.id;
            const isSettling = isDragging && dragState?.phase === 'settling';
            const hasMeta =
              item.isRecurring || item.reminders.length > 0 || item.tagIds.length > 0;

            let cardStyle: React.CSSProperties | undefined;
            if (dragState) {
              if (isDragging) {
                cardStyle = {
                  transform: `translate3d(0, ${dragState.offsetY}px, 0) scale(${isSettling ? 1 : 1.02})`,
                  transition: isSettling
                    ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 200ms ease'
                    : 'box-shadow 180ms ease, border-color 180ms ease',
                  zIndex: 30,
                  position: 'relative',
                  willChange: 'transform',
                };
              } else {
                let shiftY = 0;
                if (
                  dragState.fromIdx < dragState.targetIdx &&
                  idx > dragState.fromIdx &&
                  idx <= dragState.targetIdx
                ) {
                  shiftY = -dragState.draggedStep;
                } else if (
                  dragState.fromIdx > dragState.targetIdx &&
                  idx >= dragState.targetIdx &&
                  idx < dragState.fromIdx
                ) {
                  shiftY = dragState.draggedStep;
                }
                cardStyle = {
                  transform: `translate3d(0, ${shiftY}px, 0)`,
                  transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  willChange: 'transform',
                };
              }
            }

            return (
              <li
                key={item.id}
                data-task-id={item.id}
                style={cardStyle}
                className={`rounded-2xl border-2 bg-white p-4 dark:bg-slate-900 ${
                  isDragging
                    ? 'border-blue-500 shadow-2xl ring-2 ring-blue-500/30'
                    : overdue
                      ? 'border-red-300 border-l-4 border-l-red-500 shadow-md hover:shadow-lg dark:border-red-900/70 dark:border-l-red-500'
                      : done
                        ? 'border-emerald-200 shadow-md hover:shadow-lg dark:border-emerald-900/60'
                        : 'border-slate-200/90 shadow-md hover:shadow-lg dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <button
                      type="button"
                      onPointerDown={(e) => handleDragStart(e, item.id)}
                      onPointerMove={handleDragMove}
                      onPointerUp={handleDragEnd}
                      onPointerCancel={handleDragEnd}
                      className="mt-0.5 shrink-0 touch-none cursor-grab rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      title="Arrastar para reordenar"
                      aria-label={`Arrastar para reordenar ${item.title}`}
                    >
                      <GripVertical className="h-5 w-5" />
                    </button>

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
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                          {item.description}
                        </p>
                      )}

                      {hasMeta && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {item.isRecurring && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                              <Repeat className="h-3 w-3" aria-hidden="true" />
                              {formatRecurrenceSummaryPT(item.recurrence)}
                            </span>
                          )}
                          {item.reminders.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                              <Bell className="h-3 w-3" aria-hidden="true" />
                              {item.reminders.length}
                            </span>
                          )}
                          {item.tagIds.map((id) => {
                            const tag = tagMap.get(id);
                            return tag ? <TagPill key={id} tag={tag} /> : null;
                          })}
                        </div>
                      )}

                      {(item.dueDate || lateLabel) && (
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          {item.dueDate && (
                            <span>{formatTaskDueBR(item.dueDate, item.dueTime)}</span>
                          )}
                          {lateLabel && (
                            <span className="font-semibold text-red-600 dark:text-red-400">
                              · {lateLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    {item.isRecurring && overdue && (
                      <button
                        type="button"
                        onClick={() => handleIgnoreOccurrence(item)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800"
                        title="Ignorar ocorrência"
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

      <TaskFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingItem={editingItem}
        tags={tags}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir tarefa"
        message={`Deseja excluir "${deleteTarget?.title}"?`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        busy={saving}
      />
    </div>
  );
}
