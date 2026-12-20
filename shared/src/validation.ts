import { RecurrenceRule, ReminderConfig } from './types.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidDateStr(value?: string | null): boolean {
  if (!value || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

export function isValidTimeStr(value?: string | null): boolean {
  if (!value) return false;
  return TIME_RE.test(value);
}

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function validateProgress(progress: number): string | null {
  if (typeof progress !== 'number' || Number.isNaN(progress)) {
    return 'O percentual de progresso deve ser um número.';
  }
  if (progress < 0 || progress > 100) {
    return 'O percentual de progresso deve estar entre 0% e 100%.';
  }
  return null;
}

export function validateRecurrence(rule: RecurrenceRule): string | null {
  if (!isValidDateStr(rule.startDate)) {
    return 'A data inicial da recorrência é inválida.';
  }
  if (rule.endDate) {
    if (!isValidDateStr(rule.endDate)) {
      return 'A data final da recorrência é inválida.';
    }
    if (rule.endDate < rule.startDate) {
      return 'A data final da recorrência não pode ser anterior à data inicial.';
    }
  }
  if (rule.frequency === 'weekly') {
    if (!rule.daysOfWeek || rule.daysOfWeek.length === 0) {
      return 'Selecione ao menos um dia da semana para recorrência semanal.';
    }
    if (rule.daysOfWeek.some((d) => d < 0 || d > 6 || !Number.isInteger(d))) {
      return 'Dias da semana inválidos na recorrência.';
    }
  }
  if (rule.frequency === 'monthly') {
    const dom = rule.dayOfMonth;
    if (!dom || !Number.isInteger(dom) || dom < 1 || dom > 31) {
      return 'O dia do mês na recorrência mensal deve estar entre 1 e 31.';
    }
  }
  return null;
}

export function validateReminders(reminders: ReminderConfig[]): string | null {
  for (const r of reminders) {
    if (r.offsetType === 'custom') {
      if (!isValidDateStr(r.customDate) || !isValidTimeStr(r.customTime)) {
        return 'Lembrete personalizado exige data e horário válidos.';
      }
    }
  }
  return null;
}

export function validateEventDates(
  startDate: string,
  endDate: string,
  allDay: boolean,
  startTime?: string,
  endTime?: string,
): string | null {
  if (!isValidDateStr(startDate)) return 'Data inicial do evento inválida.';
  if (!isValidDateStr(endDate)) return 'Data final do evento inválida.';
  if (endDate < startDate) return 'A data final não pode ser anterior à data inicial.';
  if (!allDay) {
    if (startTime && !isValidTimeStr(startTime)) return 'Horário inicial inválido.';
    if (endTime && !isValidTimeStr(endTime)) return 'Horário final inválido.';
    if (startDate === endDate && startTime && endTime && endTime < startTime) {
      return 'O horário final não pode ser anterior ao horário inicial.';
    }
  }
  return null;
}

export function validateGoalDates(startDate: string, deadline: string): string | null {
  if (!isValidDateStr(startDate)) return 'Data de início da meta inválida.';
  if (!isValidDateStr(deadline)) return 'Prazo final da meta inválido.';
  if (deadline < startDate) return 'O prazo final não pode ser anterior à data de início.';
  return null;
}
