import { DEFAULT_TIMEZONE } from './types.js';

export interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  weekday: number; // 0=Sun..6=Sat
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getZonedParts(date: Date, timeZone: string = DEFAULT_TIMEZONE): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const rawHour = Number(map.hour);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute);
  const second = Number(map.second);
  const weekday = WEEKDAY_MAP[map.weekday] ?? 0;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    timeStr: `${pad2(hour)}:${pad2(minute)}`,
  };
}

/**
 * Converts a local wall-clock date (YYYY-MM-DD) + time (HH:mm) in an IANA timezone
 * into a UTC Date object. Uses 2-step iterative offset refinement for DST accuracy.
 */
export function zonedDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string = DEFAULT_TIMEZONE,
): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const targetUtcMillis = Date.UTC(y, m - 1, d, hh, mm, 0, 0);

  let guess = new Date(targetUtcMillis);
  for (let i = 0; i < 3; i++) {
    const parts = getZonedParts(guess, timeZone);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      0,
    );
    const diff = targetUtcMillis - asUtc;
    if (diff === 0) break;
    guess = new Date(guess.getTime() + diff);
  }
  return guess;
}

export function getTodayDateStr(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  return getZonedParts(now, timeZone).dateStr;
}

export function parseDateStr(dateStr: string): { year: number; month: number; day: number } {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

export function toDateStr(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function addDays(dateStr: string, days: number): string {
  const { year, month, day } = parseDateStr(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return toDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDays(fromDateStr: string, toDateStrVal: string): number {
  const a = parseDateStr(fromDateStr);
  const b = parseDateStr(toDateStrVal);
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

export function getWeekdayOfDateStr(dateStr: string): number {
  const { year, month, day } = parseDateStr(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatDateBR(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function formatDateTimeBR(
  isoOrDateStr?: string | null,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  if (!isoOrDateStr) return '—';
  const dt = new Date(isoOrDateStr);
  if (Number.isNaN(dt.getTime())) return isoOrDateStr;
  const p = getZonedParts(dt, timeZone);
  return `${pad2(p.day)}/${pad2(p.month)}/${p.year} às ${p.timeStr}`;
}

export function formatTaskDueBR(dueDate?: string, dueTime?: string): string {
  if (!dueDate) return 'Sem prazo';
  const base = formatDateBR(dueDate);
  return dueTime ? `${base} às ${dueTime}` : base;
}

export function formatOpenAgePT(
  createdAtIso: string,
  timeZone: string = DEFAULT_TIMEZONE,
  now: Date = new Date(),
): string {
  const createdDate = getZonedParts(new Date(createdAtIso), timeZone).dateStr;
  const today = getTodayDateStr(timeZone, now);
  const days = Math.max(0, diffDays(createdDate, today));
  if (days === 0) return 'Criada hoje';
  if (days === 1) return 'Criada há 1 dia';
  return `Criada há ${days} dias`;
}

export function isItemOverdue(
  dueDate: string | undefined,
  dueTime: string | undefined,
  status: string,
  timeZone: string = DEFAULT_TIMEZONE,
  now: Date = new Date(),
): boolean {
  if (!dueDate) return false;
  if (status === 'concluida' || status === 'cancelada' || status === 'ignorada') return false;
  const today = getTodayDateStr(timeZone, now);
  if (dueDate < today) return true;
  if (dueDate > today) return false;
  if (!dueTime) return false;
  const nowTime = getZonedParts(now, timeZone).timeStr;
  return dueTime < nowTime;
}

export function formatOverdueDurationPT(
  dueDate: string,
  dueTime: string | undefined,
  timeZone: string = DEFAULT_TIMEZONE,
  now: Date = new Date(),
): string | null {
  const today = getTodayDateStr(timeZone, now);
  const daysLate = diffDays(dueDate, today);
  if (daysLate > 1) return `Atrasada há ${daysLate} dias`;
  if (daysLate === 1) return 'Atrasada há 1 dia';
  if (daysLate === 0 && dueTime) {
    const dueUtc = zonedDateTimeToUtc(dueDate, dueTime, timeZone);
    const diffMin = Math.floor((now.getTime() - dueUtc.getTime()) / 60_000);
    if (diffMin <= 0) return null;
    if (diffMin < 60) return `Atrasada há ${diffMin} min`;
    const hours = Math.floor(diffMin / 60);
    return hours === 1 ? 'Atrasada há 1 hora' : `Atrasada há ${hours} horas`;
  }
  return null;
}

export function getIsoWeekKey(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const p = getZonedParts(date, timeZone);
  const temp = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${pad2(weekNo)}`;
}

export const WEEKDAY_NAMES_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export const WEEKDAY_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
