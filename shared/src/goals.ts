import { Goal } from './types.js';
import { diffDays, getTodayDateStr } from './dates.js';

export type GoalPaceStatus = 'adiantada' | 'no_ritmo' | 'atrasada' | 'concluida' | 'nao_iniciada';

export interface GoalMetrics {
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  overdueDays: number;
  expectedLinearProgress: number;
  paceStatus: GoalPaceStatus;
  paceLabel: string;
  paceDisclaimer: string;
  isOverdue: boolean;
}

export function computeGoalMetrics(
  goal: Goal,
  timeZone: string,
  now: Date = new Date(),
): GoalMetrics {
  const today = getTodayDateStr(timeZone, now);
  const totalDays = Math.max(1, diffDays(goal.startDate, goal.deadline));
  const rawElapsed = diffDays(goal.startDate, today);
  const elapsedDays = Math.max(0, rawElapsed);
  const rawRemaining = diffDays(today, goal.deadline);
  const isCompleted = goal.status === 'concluida' || goal.progress >= 100;

  const remainingDays = isCompleted ? 0 : Math.max(0, rawRemaining);
  const overdueDays = isCompleted ? 0 : Math.max(0, -rawRemaining);
  const isOverdue = !isCompleted && rawRemaining < 0;

  const expectedLinearProgress = Math.min(
    100,
    Math.max(0, Math.round((elapsedDays / totalDays) * 100)),
  );

  let paceStatus: GoalPaceStatus;
  let paceLabel: string;

  if (isCompleted) {
    paceStatus = 'concluida';
    paceLabel = 'Meta concluída';
  } else if (today < goal.startDate) {
    paceStatus = 'nao_iniciada';
    paceLabel = 'Prazo ainda não iniciado';
  } else {
    const delta = goal.progress - expectedLinearProgress;
    if (delta >= 10) {
      paceStatus = 'adiantada';
      paceLabel = `Acima da referência linear (${expectedLinearProgress}% esperado)`;
    } else if (delta <= -10) {
      paceStatus = 'atrasada';
      paceLabel = `Abaixo da referência linear (${expectedLinearProgress}% esperado)`;
    } else {
      paceStatus = 'no_ritmo';
      paceLabel = `No ritmo da referência linear (${expectedLinearProgress}% esperado)`;
    }
  }

  return {
    totalDays,
    elapsedDays,
    remainingDays,
    overdueDays,
    expectedLinearProgress,
    paceStatus,
    paceLabel,
    paceDisclaimer: 'Referência linear baseada no tempo decorrido — não é uma previsão exata.',
    isOverdue,
  };
}
