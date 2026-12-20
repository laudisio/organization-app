import {
  RecurrenceRule,
  Task,
  TaskDisplayItem,
  TaskOccurrence,
} from './types.js';
import {
  addDays,
  daysInMonth,
  getWeekdayOfDateStr,
  parseDateStr,
  toDateStr,
} from './dates.js';

/**
 * Generates all occurrence dates (YYYY-MM-DD) for a recurrence rule within [rangeStart, rangeEnd] (inclusive).
 */
export function generateOccurrenceDates(
  rule: RecurrenceRule,
  rangeStart: string,
  rangeEnd: string,
): string[] {
  const effectiveStart = rule.startDate > rangeStart ? rule.startDate : rangeStart;
  const effectiveEnd = rule.endDate && rule.endDate < rangeEnd ? rule.endDate : rangeEnd;

  if (effectiveStart > effectiveEnd) return [];

  if (rule.frequency === 'daily') {
    const dates: string[] = [];
    let current = effectiveStart;
    while (current <= effectiveEnd) {
      dates.push(current);
      current = addDays(current, 1);
    }
    return dates;
  }

  if (rule.frequency === 'weekly') {
    const daysSet = new Set(
      rule.daysOfWeek && rule.daysOfWeek.length > 0
        ? rule.daysOfWeek
        : [getWeekdayOfDateStr(rule.startDate)],
    );
    const dates: string[] = [];
    let current = effectiveStart;
    while (current <= effectiveEnd) {
      if (daysSet.has(getWeekdayOfDateStr(current))) {
        dates.push(current);
      }
      current = addDays(current, 1);
    }
    return dates;
  }

  if (rule.frequency === 'monthly') {
    const targetDay = rule.dayOfMonth ?? parseDateStr(rule.startDate).day;
    const overflow = rule.monthlyOverflow ?? 'last_valid_day';
    const startParts = parseDateStr(effectiveStart);
    const endParts = parseDateStr(effectiveEnd);

    const dates: string[] = [];
    let year = startParts.year;
    let month = startParts.month;

    while (year < endParts.year || (year === endParts.year && month <= endParts.month)) {
      const maxDay = daysInMonth(year, month);
      let candidateDay: number | null = targetDay;
      if (targetDay > maxDay) {
        candidateDay = overflow === 'last_valid_day' ? maxDay : null;
      }
      if (candidateDay !== null) {
        const candidate = toDateStr(year, month, candidateDay);
        if (candidate >= effectiveStart && candidate <= effectiveEnd) {
          dates.push(candidate);
        }
      }
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
    return dates;
  }

  return [];
}

/**
 * Resolves a Task + its persisted TaskOccurrence records into displayable items
 * over [rangeStart, rangeEnd], while ALWAYS retaining any overdue/uncompleted
 * occurrences from before rangeStart (from rule.startDate up to today) so that
 * missed occurrences never vanish when the next occurrence arrives.
 */
export function resolveTaskDisplayItems(
  tasks: Task[],
  occurrences: TaskOccurrence[],
  rangeStart: string,
  rangeEnd: string,
  todayStr: string,
): TaskDisplayItem[] {
  const occByTaskAndDate = new Map<string, TaskOccurrence>();
  const occsByTask = new Map<string, TaskOccurrence[]>();

  for (const occ of occurrences) {
    occByTaskAndDate.set(`${occ.taskId}::${occ.occurrenceDate}`, occ);
    const list = occsByTask.get(occ.taskId) ?? [];
    list.push(occ);
    occsByTask.set(occ.taskId, list);
  }

  const results: TaskDisplayItem[] = [];

  for (const task of tasks) {
    if (!task.recurrence) {
      results.push({
        id: task.id,
        taskId: task.id,
        isRecurring: false,
        title: task.title,
        description: task.description,
        tagIds: task.tagIds,
        priority: task.priority,
        dueDate: task.dueDate,
        dueTime: task.dueTime,
        status: task.status,
        archived: task.archived,
        reminders: task.reminders,
        recurrence: null,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        completedAt: task.completedAt,
        version: task.version,
      });
      continue;
    }

    // For recurring tasks, generate from min(rule.startDate, rangeStart) through max(todayStr, rangeEnd)
    // so that ALL overdue occurrences from the start of the series remain visible until completed or ignored.
    const genStart = task.recurrence.startDate < rangeStart ? task.recurrence.startDate : rangeStart;
    const genEnd = rangeEnd > todayStr ? rangeEnd : todayStr;
    const generatedDates = generateOccurrenceDates(task.recurrence, genStart, genEnd);
    const includedDates = new Set<string>();

    for (const occDate of generatedDates) {
      const saved = occByTaskAndDate.get(`${task.id}::${occDate}`);
      const effectiveDueDate = saved?.overrideDueDate ?? occDate;
      const status = saved?.status ?? (task.status === 'cancelada' ? 'cancelada' : 'pendente');

      // Keep if inside requested window OR if it is overdue and still open (pendente / em_andamento)
      const inWindow = effectiveDueDate >= rangeStart && effectiveDueDate <= rangeEnd;
      const isUnresolvedPast =
        effectiveDueDate < todayStr && (status === 'pendente' || status === 'em_andamento');

      if (!inWindow && !isUnresolvedPast) {
        continue;
      }

      includedDates.add(occDate);
      results.push(buildOccurrenceDisplayItem(task, occDate, saved));
    }

    // Also include any persisted occurrence whose date falls outside current rule (e.g., series was edited/moved)
    // so completed/overridden occurrence history or active overrides aren't lost.
    const taskOccs = occsByTask.get(task.id) ?? [];
    for (const saved of taskOccs) {
      if (includedDates.has(saved.occurrenceDate)) continue;
      const effectiveDueDate = saved.overrideDueDate ?? saved.occurrenceDate;
      const inWindow = effectiveDueDate >= rangeStart && effectiveDueDate <= rangeEnd;
      const isUnresolvedPast =
        effectiveDueDate < todayStr && (saved.status === 'pendente' || saved.status === 'em_andamento');
      if (inWindow || isUnresolvedPast) {
        results.push(buildOccurrenceDisplayItem(task, saved.occurrenceDate, saved));
      }
    }
  }

  return results;
}

export function buildOccurrenceDisplayItem(
  task: Task,
  occurrenceDate: string,
  saved?: TaskOccurrence,
): TaskDisplayItem {
  return {
    id: saved?.id ?? `${task.id}::${occurrenceDate}`,
    taskId: task.id,
    isRecurring: true,
    occurrenceDate,
    title: saved?.overrideTitle ?? task.title,
    description: saved?.overrideDescription ?? task.description,
    tagIds: saved?.overrideTagIds ?? task.tagIds,
    priority: saved?.overridePriority ?? task.priority,
    dueDate: saved?.overrideDueDate ?? occurrenceDate,
    dueTime: saved?.overrideDueTime ?? task.dueTime,
    status: saved?.status ?? (task.status === 'cancelada' ? 'cancelada' : 'pendente'),
    archived: task.archived,
    reminders: saved?.overrideReminders ?? task.reminders,
    recurrence: task.recurrence,
    createdAt: task.createdAt,
    updatedAt: saved?.updatedAt ?? task.updatedAt,
    completedAt: saved?.completedAt ?? null,
    version: saved?.version ?? task.version,
  };
}

export function formatRecurrenceSummaryPT(rule?: RecurrenceRule | null): string {
  if (!rule) return 'Avulsa';
  const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  if (rule.frequency === 'daily') return 'Diária';
  if (rule.frequency === 'weekly') {
    const selected = (rule.daysOfWeek ?? []).sort((a, b) => a - b).map((d) => days[d]).join(', ');
    return selected ? `Semanal (${selected})` : 'Semanal';
  }
  const day = rule.dayOfMonth ?? 1;
  if (day >= 29) {
    const mode = rule.monthlyOverflow === 'skip_month' ? 'pula meses sem o dia' : 'usa último dia válido';
    return `Mensal (dia ${day} · ${mode})`;
  }
  return `Mensal (dia ${day})`;
}
