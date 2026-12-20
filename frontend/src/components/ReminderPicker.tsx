import { Bell, Plus, Trash2 } from 'lucide-react';
import { ReminderConfig, ReminderOffsetType } from '@organization-app/shared';

const OFFSET_OPTIONS: Array<{ value: ReminderOffsetType; label: string }> = [
  { value: 'at_time', label: 'No horário agendado' },
  { value: '15m_before', label: '15 minutos antes' },
  { value: '1h_before', label: '1 hora antes' },
  { value: '1d_before', label: '1 dia antes' },
  { value: 'custom', label: 'Data e horário personalizados' },
];

export function ReminderPicker({
  reminders,
  onChange,
}: {
  reminders: ReminderConfig[];
  onChange: (next: ReminderConfig[]) => void;
}) {
  const addReminder = () => {
    onChange([
      ...reminders,
      {
        id: `remcfg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        offsetType: '1h_before',
        enabled: true,
      },
    ]);
  };

  const update = (id: string, patch: Partial<ReminderConfig>) => {
    onChange(reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const remove = (id: string) => {
    onChange(reminders.filter((r) => r.id !== id));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          <Bell className="h-4 w-4 text-blue-600" aria-hidden="true" />
          Lembretes por e-mail (opcional)
        </label>
        <button
          type="button"
          onClick={addReminder}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar lembrete
        </button>
      </div>

      {reminders.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Nenhum lembrete configurado para este item.
        </p>
      ) : (
        <div className="space-y-2">
          {reminders.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60"
            >
              <select
                value={r.offsetType}
                onChange={(e) =>
                  update(r.id, { offsetType: e.target.value as ReminderOffsetType })
                }
                className="input-field flex-1 min-w-[180px]"
                aria-label="Momento do lembrete"
              >
                {OFFSET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {r.offsetType === 'custom' && (
                <>
                  <input
                    type="date"
                    value={r.customDate || ''}
                    onChange={(e) => update(r.id, { customDate: e.target.value })}
                    className="input-field w-auto"
                    aria-label="Data personalizada do lembrete"
                    required
                  />
                  <input
                    type="time"
                    value={r.customTime || '09:00'}
                    onChange={(e) => update(r.id, { customTime: e.target.value })}
                    className="input-field w-auto"
                    aria-label="Horário personalizado do lembrete"
                    required
                  />
                </>
              )}

              <button
                type="button"
                onClick={() => remove(r.id)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                aria-label="Remover lembrete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
