import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Edit3,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import {
  CalendarEvent,
  MONTH_NAMES_PT,
  WEEKDAY_SHORT_PT,
  addDays,
  daysInMonth,
  diffDays,
  formatDateBR,
  formatTaskDueBR,
  getTodayDateStr,
  getWeekdayOfDateStr,
  isItemOverdue,
  parseDateStr,
  resolveTaskDisplayItems,
  toDateStr,
} from '@organization-app/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EventFormModal } from '../components/EventFormModal';
import { TaskStatusBadge } from '../components/StatusBadge';
import { TaskFormModal } from '../components/TaskFormModal';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';

type CalendarView = 'month' | 'week' | 'day' | 'agenda';

interface EventWeekSpan {
  event: CalendarEvent;
  startCol: number; // 0..6
  endCol: number; // 0..6
  continuesLeft: boolean;
  continuesRight: boolean;
  lane: number;
}

function buildWeekSpans(weekDates: string[], events: CalendarEvent[]): EventWeekSpan[] {
  const weekStart = weekDates[0];
  const weekEnd = weekDates[6];
  const overlapping = events
    .filter((e) => e.startDate <= weekEnd && e.endDate >= weekStart)
    .sort((a, b) => {
      if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
      return b.endDate.localeCompare(a.endDate);
    });

  const lanes: number[][] = [];
  const spans: EventWeekSpan[] = [];

  for (const ev of overlapping) {
    const startCol = ev.startDate <= weekStart ? 0 : diffDays(weekStart, ev.startDate);
    const endCol = ev.endDate >= weekEnd ? 6 : diffDays(weekStart, ev.endDate);
    const continuesLeft = ev.startDate < weekStart;
    const continuesRight = ev.endDate > weekEnd;

    let laneIdx = 0;
    while (true) {
      if (!lanes[laneIdx]) lanes[laneIdx] = [];
      const occupied = lanes[laneIdx];
      let conflict = false;
      for (let c = startCol; c <= endCol; c++) {
        if (occupied.includes(c)) {
          conflict = true;
          break;
        }
      }
      if (!conflict) {
        for (let c = startCol; c <= endCol; c++) occupied.push(c);
        break;
      }
      laneIdx += 1;
    }

    spans.push({
      event: ev,
      startCol,
      endCol,
      continuesLeft,
      continuesRight,
      lane: laneIdx,
    });
  }

  return spans;
}

export function CalendarPage() {
  const { data, timezone, runMutation, saving } = useAppData();
  const todayStr = getTodayDateStr(timezone);

  const [view, setView] = useState<CalendarView>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'agenda' : 'month',
  );
  const [cursorDate, setCursorDate] = useState(todayStr);
  const [selectedDay, setSelectedDay] = useState(todayStr);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [deleteEventTarget, setDeleteEventTarget] = useState<CalendarEvent | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);

  const tags = data?.tags ?? [];
  const events = data?.events ?? [];
  const goals = data?.goals ?? [];

  const { year: curYear, month: curMonth } = parseDateStr(cursorDate);

  // Build visible range for resolving recurring tasks
  const { rangeStart, rangeEnd, monthWeeks } = useMemo(() => {
    if (view === 'month') {
      const firstOfMonth = toDateStr(curYear, curMonth, 1);
      const lastOfMonth = toDateStr(curYear, curMonth, daysInMonth(curYear, curMonth));
      const startOffset = getWeekdayOfDateStr(firstOfMonth);
      const gridStart = addDays(firstOfMonth, -startOffset);
      const weeks: string[][] = [];
      let d = gridStart;
      while (weeks.length < 6) {
        const week: string[] = [];
        for (let i = 0; i < 7; i++) {
          week.push(d);
          d = addDays(d, 1);
        }
        weeks.push(week);
        if (week[6] >= lastOfMonth && weeks.length >= 4) break;
      }
      return {
        rangeStart: weeks[0][0],
        rangeEnd: weeks[weeks.length - 1][6],
        monthWeeks: weeks,
      };
    }

    if (view === 'week') {
      const weekday = getWeekdayOfDateStr(cursorDate);
      const start = addDays(cursorDate, -weekday);
      const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
      return { rangeStart: week[0], rangeEnd: week[6], monthWeeks: [week] };
    }

    if (view === 'day') {
      return { rangeStart: cursorDate, rangeEnd: cursorDate, monthWeeks: [] };
    }

    // agenda: 30 days from cursorDate
    return {
      rangeStart: cursorDate,
      rangeEnd: addDays(cursorDate, 30),
      monthWeeks: [],
    };
  }, [view, curYear, curMonth, cursorDate]);

  const resolvedTasks = useMemo(() => {
    if (!data) return [];
    const active = data.tasks.filter((t) => !t.archived);
    return resolveTaskDisplayItems(active, data.occurrences, rangeStart, rangeEnd, todayStr);
  }, [data, rangeStart, rangeEnd, todayStr]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, typeof resolvedTasks>();
    for (const t of resolvedTasks) {
      if (!t.dueDate) continue;
      const list = map.get(t.dueDate) ?? [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    return map;
  }, [resolvedTasks]);

  const goalsByDate = useMemo(() => {
    const map = new Map<string, typeof goals>();
    for (const g of goals) {
      const list = map.get(g.deadline) ?? [];
      list.push(g);
      map.set(g.deadline, list);
    }
    return map;
  }, [goals]);

  const navigate = (dir: -1 | 1) => {
    if (view === 'month') {
      let m = curMonth + dir;
      let y = curYear;
      if (m < 1) {
        m = 12;
        y -= 1;
      } else if (m > 12) {
        m = 1;
        y += 1;
      }
      setCursorDate(toDateStr(y, m, 1));
    } else if (view === 'week') {
      setCursorDate(addDays(cursorDate, dir * 7));
    } else if (view === 'day') {
      const next = addDays(cursorDate, dir);
      setCursorDate(next);
      setSelectedDay(next);
    } else {
      setCursorDate(addDays(cursorDate, dir * 14));
    }
  };

  // Selected day details
  const selectedDayEvents = useMemo(
    () => events.filter((e) => e.startDate <= selectedDay && e.endDate >= selectedDay),
    [events, selectedDay],
  );
  const selectedDayTasks = tasksByDate.get(selectedDay) ?? [];
  const selectedDayGoals = goalsByDate.get(selectedDay) ?? [];

  const agendaDays = useMemo(() => {
    if (view !== 'agenda') return [];
    const list: string[] = [];
    for (let i = 0; i <= 30; i++) {
      const d = addDays(cursorDate, i);
      const hasEv = events.some((e) => e.startDate <= d && e.endDate >= d);
      const hasT = (tasksByDate.get(d)?.length ?? 0) > 0;
      const hasG = (goalsByDate.get(d)?.length ?? 0) > 0;
      if (hasEv || hasT || hasG || d === todayStr) {
        list.push(d);
      }
    }
    return list;
  }, [view, cursorDate, events, tasksByDate, goalsByDate, todayStr]);

  const handleDeleteEvent = async () => {
    if (!deleteEventTarget) return;
    const res = await runMutation(
      () => api.deleteEvent(deleteEventTarget.id),
      'Evento excluído.',
    );
    if (res !== null) setDeleteEventTarget(null);
  };

  const titleLabel =
    view === 'month'
      ? `${MONTH_NAMES_PT[curMonth - 1]} de ${curYear}`
      : view === 'week'
        ? `${formatDateBR(rangeStart)} a ${formatDateBR(rangeEnd)}`
        : view === 'day'
          ? formatDateBR(cursorDate)
          : `Agenda (${formatDateBR(rangeStart)} – ${formatDateBR(rangeEnd)})`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Calendário
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Compromissos de vários dias, prazos de metas e tarefas agendadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setEventModalOpen(true);
            }}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" />
            Novo evento
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="btn-secondary px-2.5 py-1.5"
            aria-label="Período anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCursorDate(todayStr);
              setSelectedDay(todayStr);
            }}
            className="btn-secondary py-1.5 text-xs"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => navigate(1)}
            className="btn-secondary px-2.5 py-1.5"
            aria-label="Próximo período"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <h3 className="ml-2 text-base font-semibold text-slate-900 dark:text-white">
            {titleLabel}
          </h3>
        </div>

        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
          {(
            [
              ['month', 'Mês'],
              ['week', 'Semana'],
              ['day', 'Dia'],
              ['agenda', 'Agenda'],
            ] as Array<[CalendarView, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                view === id
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-6 rounded-sm bg-blue-600" /> Evento / Período multi-dia
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-700 dark:bg-slate-300" /> Tarefas do dia
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Tarefa atrasada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Target className="h-3.5 w-3.5 text-violet-600" /> Prazo de meta
        </span>
      </div>

      {/* Month & Week Grid Views */}
      {(view === 'month' || view === 'week') && (
        <div className="card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
            {WEEKDAY_SHORT_PT.map((w) => (
              <div key={w} className="py-2">
                {w}
              </div>
            ))}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {monthWeeks.map((week) => {
              const spans = buildWeekSpans(week, events);
              const laneCount = spans.reduce((max, s) => Math.max(max, s.lane + 1), 0);

              return (
                <div key={week[0]} className="relative">
                  {/* Day numbers & task/goal indicators */}
                  <div className="grid grid-cols-7 divide-x divide-slate-200 dark:divide-slate-800">
                    {week.map((dateStr) => {
                      const dParts = parseDateStr(dateStr);
                      const isCurrentMonth = view === 'week' || dParts.month === curMonth;
                      const isToday = dateStr === todayStr;
                      const isSelected = dateStr === selectedDay;
                      const dayTasks = tasksByDate.get(dateStr) ?? [];
                      const dayGoals = goalsByDate.get(dateStr) ?? [];
                      const hasOverdue = dayTasks.some((t) =>
                        isItemOverdue(t.dueDate, t.dueTime, t.status, timezone),
                      );

                      return (
                        <button
                          key={dateStr}
                          type="button"
                          onClick={() => setSelectedDay(dateStr)}
                          className={`flex min-h-[108px] flex-col p-1.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                            !isCurrentMonth ? 'bg-slate-50/60 opacity-50 dark:bg-slate-950/40' : ''
                          } ${isSelected ? 'ring-2 ring-inset ring-blue-500' : ''}`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                                isToday
                                  ? 'bg-blue-600 text-white'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {dParts.day}
                            </span>

                            {dayTasks.length > 0 && (
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  hasOverdue
                                    ? 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                                title={`${dayTasks.length} tarefa(s)`}
                              >
                                {dayTasks.length}
                              </span>
                            )}
                          </div>

                          {/* Reserve vertical space for continuous multi-day event bars */}
                          <div style={{ height: `${Math.min(laneCount, 3) * 22}px` }} />

                          {/* Goal deadline & task snippets */}
                          <div className="mt-1 space-y-0.5 overflow-hidden">
                            {dayGoals.slice(0, 1).map((g) => (
                              <div
                                key={g.id}
                                className="flex items-center gap-1 truncate rounded bg-violet-100 px-1 py-0.5 text-[10px] font-medium text-violet-800 dark:bg-violet-900/40 dark:text-violet-300"
                              >
                                <Target className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">{g.title}</span>
                              </div>
                            ))}
                            {dayTasks.slice(0, 2).map((t) => {
                              const overdue = isItemOverdue(t.dueDate, t.dueTime, t.status, timezone);
                              return (
                                <div
                                  key={t.id}
                                  className={`truncate rounded px-1 py-0.5 text-[10px] ${
                                    overdue
                                      ? 'bg-red-50 font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300'
                                      : t.status === 'concluida'
                                        ? 'text-slate-400 line-through'
                                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {t.title}
                                </div>
                              );
                            })}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Continuous Multi-day Event Bars Overlay */}
                  {spans.length > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 top-8 space-y-1 px-0.5">
                      {Array.from({ length: Math.min(laneCount, 3) }).map((_, laneIdx) => {
                        const laneSpans = spans.filter((s) => s.lane === laneIdx);
                        return (
                          <div key={laneIdx} className="grid grid-cols-7 gap-0">
                            {laneSpans.map((span) => (
                              <button
                                key={`${span.event.id}-${span.startCol}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingEvent(span.event);
                                  setEventModalOpen(true);
                                }}
                                style={{
                                  gridColumn: `${span.startCol + 1} / ${span.endCol + 2}`,
                                  backgroundColor: span.event.color,
                                }}
                                className={`pointer-events-auto flex h-5 items-center truncate px-2 text-[11px] font-semibold text-white shadow-xs transition hover:brightness-110 ${
                                  span.continuesLeft ? 'rounded-l-none' : 'rounded-l-md'
                                } ${span.continuesRight ? 'rounded-r-none' : 'rounded-r-md'}`}
                                title={`${span.event.title} (${formatDateBR(span.event.startDate)} até ${formatDateBR(span.event.endDate)})`}
                              >
                                <span className="truncate">
                                  {span.continuesLeft ? '← ' : ''}
                                  {span.event.title}
                                  {span.continuesRight ? ' →' : ''}
                                </span>
                              </button>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Day View */}
      {view === 'day' && (
        <div className="card p-5">
          <p className="text-sm text-slate-500">
            Visualização diária selecionada para {formatDateBR(cursorDate)}. Consulte os itens abaixo.
          </p>
        </div>
      )}

      {/* Mobile-friendly Agenda List View */}
      {view === 'agenda' && (
        <div className="space-y-3">
          {agendaDays.length === 0 ? (
            <div className="card p-6 text-center text-sm text-slate-500">
              Nenhum evento, tarefa ou prazo de meta nos próximos 30 dias.
            </div>
          ) : (
            agendaDays.map((dayStr) => {
              const dEvents = events.filter((e) => e.startDate <= dayStr && e.endDate >= dayStr);
              const dTasks = tasksByDate.get(dayStr) ?? [];
              const dGoals = goalsByDate.get(dayStr) ?? [];
              return (
                <div key={dayStr} className="card p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {formatDateBR(dayStr)} {dayStr === todayStr ? '· Hoje' : ''}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setSelectedDay(dayStr)}
                      className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Detalhes
                    </button>
                  </div>
                  <div className="space-y-2">
                    {dEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-white"
                        style={{ backgroundColor: ev.color }}
                      >
                        <span>
                          {ev.title} ({formatDateBR(ev.startDate)} – {formatDateBR(ev.endDate)})
                        </span>
                      </div>
                    ))}
                    {dGoals.map((g) => (
                      <div
                        key={g.id}
                        className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-xs font-medium text-violet-900 dark:bg-violet-950/40 dark:text-violet-200"
                      >
                        <Target className="h-3.5 w-3.5" />
                        Prazo da meta: {g.title} ({g.progress}%)
                      </div>
                    ))}
                    {dTasks.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <span className={t.status === 'concluida' ? 'line-through opacity-60' : ''}>
                          {t.title} {t.dueTime ? `(${t.dueTime})` : ''}
                        </span>
                        <TaskStatusBadge
                          status={t.status}
                          overdue={isItemOverdue(t.dueDate, t.dueTime, t.status, timezone)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Selected Day Detail Panel */}
      <section className="card p-5" aria-label={`Detalhes do dia ${formatDateBR(selectedDay)}`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <CalendarIcon className="h-4 w-4 text-blue-600" />
            Itens de {formatDateBR(selectedDay)}
          </h3>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTaskModalOpen(true)}
              className="btn-secondary py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Tarefa neste dia
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingEvent(null);
                setEventModalOpen(true);
              }}
              className="btn-primary py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Evento neste dia
            </button>
          </div>
        </div>

        {selectedDayEvents.length === 0 &&
        selectedDayTasks.length === 0 &&
        selectedDayGoals.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Nenhum evento, tarefa ou prazo de meta para esta data.
          </p>
        ) : (
          <div className="space-y-4">
            {selectedDayEvents.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Eventos ({selectedDayEvents.length})
                </h4>
                <ul className="space-y-2">
                  {selectedDayEvents.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="h-8 w-1.5 rounded-full"
                          style={{ backgroundColor: ev.color }}
                        />
                        <div>
                          <p className="text-sm font-medium text-slate-900 dark:text-white">
                            {ev.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {ev.startDate === ev.endDate
                              ? formatTaskDueBR(ev.startDate, ev.allDay ? undefined : ev.startTime)
                              : `${formatDateBR(ev.startDate)} até ${formatDateBR(ev.endDate)}`}
                            {ev.allDay ? ' · Dia inteiro' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEvent(ev);
                            setEventModalOpen(true);
                          }}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                          aria-label={`Editar evento ${ev.title}`}
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteEventTarget(ev)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                          aria-label={`Excluir evento ${ev.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedDayGoals.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Prazos de metas ({selectedDayGoals.length})
                </h4>
                <ul className="space-y-2">
                  {selectedDayGoals.map((g) => (
                    <li
                      key={g.id}
                      className="flex items-center justify-between rounded-lg bg-violet-50 p-3 text-sm dark:bg-violet-950/30"
                    >
                      <span className="font-medium text-violet-950 dark:text-violet-200">
                        {g.title}
                      </span>
                      <span className="font-bold text-violet-700 dark:text-violet-300">
                        {g.progress}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedDayTasks.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tarefas ({selectedDayTasks.length})
                </h4>
                <ul className="space-y-2">
                  {selectedDayTasks.map((t) => {
                    const done = t.status === 'concluida';
                    const overdue = isItemOverdue(t.dueDate, t.dueTime, t.status, timezone);
                    return (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                      >
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = done ? 'pendente' : 'concluida';
                              if (t.isRecurring && t.occurrenceDate) {
                                await runMutation(
                                  () =>
                                    api.updateOccurrence(t.taskId, t.occurrenceDate!, {
                                      status: nextStatus,
                                    }),
                                  nextStatus === 'concluida'
                                    ? 'Ocorrência concluída!'
                                    : 'Ocorrência reaberta.',
                                );
                              } else {
                                await runMutation(
                                  () =>
                                    api.updateTask(t.taskId, {
                                      status: nextStatus,
                                      version: t.version,
                                    }),
                                  nextStatus === 'concluida'
                                    ? 'Tarefa concluída!'
                                    : 'Tarefa reaberta.',
                                );
                              }
                            }}
                            className={done ? 'text-emerald-600' : 'text-slate-400 hover:text-emerald-600'}
                            aria-label={done ? `Reabrir ${t.title}` : `Concluir ${t.title}`}
                          >
                            {done ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
                          </button>
                          <span className={`text-sm ${done ? 'line-through opacity-60' : ''}`}>
                            {t.title}
                          </span>
                          {overdue && <AlertTriangle className="h-4 w-4 text-red-600" />}
                        </div>
                        <TaskStatusBadge status={t.status} overdue={overdue} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <EventFormModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        editingEvent={editingEvent}
        tags={tags}
        defaultDate={selectedDay}
      />

      <TaskFormModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        tags={tags}
        defaultDueDate={selectedDay}
      />

      <ConfirmDialog
        open={Boolean(deleteEventTarget)}
        title="Excluir evento"
        message={`Deseja excluir o evento "${deleteEventTarget?.title}"?`}
        onConfirm={handleDeleteEvent}
        onCancel={() => setDeleteEventTarget(null)}
        busy={saving}
      />
    </div>
  );
}
