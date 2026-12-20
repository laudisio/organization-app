import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  PauseCircle,
  Slash,
  XCircle,
} from 'lucide-react';
import { GoalStatus, OccurrenceStatus, Priority, Tag } from '@organization-app/shared';

export function TaskStatusBadge({
  status,
  overdue,
}: {
  status: OccurrenceStatus;
  overdue?: boolean;
}) {
  if (overdue && (status === 'pendente' || status === 'em_andamento')) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-900/40 dark:text-red-300">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Atrasada
      </span>
    );
  }

  switch (status) {
    case 'concluida':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Concluída
        </span>
      );
    case 'em_andamento':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Em andamento
        </span>
      );
    case 'cancelada':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Cancelada
        </span>
      );
    case 'ignorada':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Slash className="h-3.5 w-3.5" aria-hidden="true" />
          Ignorada
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-300">
          <Circle className="h-3.5 w-3.5" aria-hidden="true" />
          Pendente
        </span>
      );
  }
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const styles: Record<Priority, { label: string; cls: string }> = {
    alta: {
      label: 'Alta',
      cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    },
    media: {
      label: 'Média',
      cls: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300',
    },
    baixa: {
      label: 'Baixa',
      cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
  };
  const { label, cls } = styles[priority];
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${cls}`}>
      Prioridade: {label}
    </span>
  );
}

export function GoalStatusBadge({ status }: { status: GoalStatus }) {
  switch (status) {
    case 'concluida':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Concluída
        </span>
      );
    case 'em_andamento':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Em andamento
        </span>
      );
    case 'pausada':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-300">
          <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Pausada
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Circle className="h-3.5 w-3.5" aria-hidden="true" />
          Não iniciada
        </span>
      );
  }
}

export function TagPill({ tag }: { tag: Tag }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
      style={{
        backgroundColor: `${tag.color}20`,
        color: tag.color,
        border: `1px solid ${tag.color}40`,
      }}
    >
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: tag.color }}
        aria-hidden="true"
      />
      {tag.name}
    </span>
  );
}
