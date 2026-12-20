import React, { useEffect, useState } from 'react';
import {
  MonthlyOverflowStrategy,
  Priority,
  RecurrenceFrequency,
  RecurringEditScope,
  ReminderConfig,
  Tag,
  TaskDisplayItem,
  TaskStatus,
  WEEKDAY_SHORT_PT,
  getTodayDateStr,
} from '@organization-app/shared';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';
import { Modal } from './Modal';
import { ReminderPicker } from './ReminderPicker';

interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  editingItem?: TaskDisplayItem | null;
  tags: Tag[];
  defaultDueDate?: string;
}

export function TaskFormModal({
  open,
  onClose,
  editingItem,
  tags,
  defaultDueDate,
}: TaskFormModalProps) {
  const { timezone, runMutation, saving, data } = useAppData();
  const todayStr = getTodayDateStr(timezone);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [priority, setPriority] = useState<Priority>('media');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [status, setStatus] = useState<TaskStatus>('pendente');
  const [reminders, setReminders] = useState<ReminderConfig[]>([]);

  // Recurrence state
  const [isRecurring, setIsRecurring] = useState(false);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('daily');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [dayOfMonth, setDayOfMonth] = useState<number>(1);
  const [monthlyOverflow, setMonthlyOverflow] =
    useState<MonthlyOverflowStrategy>('last_valid_day');
  const [recStartDate, setRecStartDate] = useState(todayStr);
  const [recEndDate, setRecEndDate] = useState('');

  // Scope for editing recurring task
  const [editScope, setEditScope] = useState<RecurringEditScope>('this_occurrence');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editingItem) {
      setTitle(editingItem.title);
      setDescription(editingItem.description || '');
      setTagIds(editingItem.tagIds);
      setPriority(editingItem.priority);
      setDueDate(editingItem.dueDate || '');
      setDueTime(editingItem.dueTime || '');
      setStatus(
        editingItem.status === 'ignorada' ? 'pendente' : (editingItem.status as TaskStatus),
      );
      setReminders(editingItem.reminders || []);
      const rec = editingItem.recurrence;
      setIsRecurring(Boolean(rec));
      setShowMoreOptions(
        Boolean(editingItem.description || rec || (editingItem.reminders && editingItem.reminders.length > 0)),
      );
      if (rec) {
        setFrequency(rec.frequency);
        setDaysOfWeek(rec.daysOfWeek || [1, 3, 5]);
        setDayOfMonth(rec.dayOfMonth || 1);
        setMonthlyOverflow(rec.monthlyOverflow || 'last_valid_day');
        setRecStartDate(rec.startDate);
        setRecEndDate(rec.endDate || '');
        setEditScope('this_occurrence');
      } else {
        setRecStartDate(editingItem.dueDate || todayStr);
        setRecEndDate('');
      }
    } else {
      setTitle('');
      setDescription('');
      setTagIds([]);
      setPriority('media');
      setDueDate(defaultDueDate || '');
      setDueTime('');
      setStatus('pendente');
      setReminders([]);
      setIsRecurring(false);
      setShowMoreOptions(false);
      setFrequency('daily');
      setDaysOfWeek([1, 3, 5]);
      setDayOfMonth(Number(todayStr.split('-')[2]) || 1);
      setMonthlyOverflow('last_valid_day');
      setRecStartDate(defaultDueDate || todayStr);
      setRecEndDate('');
    }
  }, [open, editingItem, defaultDueDate, todayStr]);

  const toggleTag = (id: string) => {
    setTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleWeekday = (d: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Informe o título da tarefa.');
      return;
    }

    if (isRecurring && frequency === 'weekly' && daysOfWeek.length === 0) {
      setFormError('Selecione ao menos um dia da semana para a recorrência.');
      return;
    }

    if (isRecurring && recEndDate && recEndDate < recStartDate) {
      setFormError('A data final da recorrência não pode ser anterior à data inicial.');
      return;
    }

    const recurrencePayload = isRecurring
      ? {
          frequency,
          ...(frequency === 'weekly' ? { daysOfWeek } : {}),
          ...(frequency === 'monthly' ? { dayOfMonth, monthlyOverflow } : {}),
          startDate: recStartDate || todayStr,
          ...(recEndDate ? { endDate: recEndDate } : {}),
        }
      : null;

    if (editingItem) {
      const baseTask = data?.tasks.find((t) => t.id === editingItem.taskId);
      const res = await runMutation(
        () =>
          api.updateTask(editingItem.taskId, {
            title: title.trim(),
            description: description.trim(),
            tagIds,
            priority,
            dueDate: isRecurring && editScope === 'this_and_future' ? recStartDate : dueDate || undefined,
            dueTime: dueTime || undefined,
            status,
            reminders,
            recurrence:
              editingItem.isRecurring && editScope === 'this_occurrence'
                ? undefined
                : recurrencePayload,
            version: baseTask?.version ?? editingItem.version,
            ...(editingItem.isRecurring
              ? { scope: editScope, occurrenceDate: editingItem.occurrenceDate }
              : {}),
          }),
        'Tarefa atualizada com sucesso.',
      );
      if (res) onClose();
    } else {
      const res = await runMutation(
        () =>
          api.createTask({
            title: title.trim(),
            description: description.trim() || undefined,
            tagIds,
            priority,
            dueDate: isRecurring ? recStartDate : dueDate || undefined,
            dueTime: dueTime || undefined,
            status,
            reminders,
            recurrence: recurrencePayload,
          }),
        'Tarefa criada com sucesso.',
      );
      if (res) onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? 'Editar tarefa' : 'Nova tarefa'}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {formError}
          </div>
        )}

        {editingItem?.isRecurring && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 dark:border-blue-900/50 dark:bg-blue-950/30">
            <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">
              Esta é uma tarefa recorrente. Como deseja aplicar a alteração?
            </p>
            <div className="mt-2 flex flex-wrap gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                <input
                  type="radio"
                  name="editScope"
                  value="this_occurrence"
                  checked={editScope === 'this_occurrence'}
                  onChange={() => setEditScope('this_occurrence')}
                />
                Alterar apenas esta ocorrência
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                <input
                  type="radio"
                  name="editScope"
                  value="this_and_future"
                  checked={editScope === 'this_and_future'}
                  onChange={() => setEditScope('this_and_future')}
                />
                Alterar esta e as próximas
              </label>
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Título *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Revisar orçamento mensal"
            className="input-field"
            required
          />
        </div>

        <div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!isRecurring && (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Data (opcional)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="input-field"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Horário (opcional)
              </label>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
        </div>

        {/* Tags */}
        {tags.length > 0 && (
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Etiquetas
            </label>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const selected = tagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      selected
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: selected ? '#ffffff' : tag.color }}
                    />
                    {tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowMoreOptions((prev) => !prev)}
          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
        >
          {showMoreOptions
            ? 'Ocultar opções avançadas'
            : '+ Mais opções (descrição, recorrência e lembretes)'}
        </button>

        {showMoreOptions && (
          <div className="space-y-4 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Descrição
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Detalhes ou observações..."
                className="input-field"
              />
            </div>

            {editingItem && (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className="input-field"
                >
                  <option value="pendente">Pendente</option>
                  <option value="em_andamento">Em andamento</option>
                  <option value="concluida">Concluída</option>
                  <option value="cancelada">Cancelada</option>
                </select>
              </div>
            )}

            {/* Recurrence */}
            {!(editingItem?.isRecurring && editScope === 'this_occurrence') && (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Tarefa recorrente
                </label>

                {isRecurring && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Frequência
                        </label>
                        <select
                          value={frequency}
                          onChange={(e) => setFrequency(e.target.value as RecurrenceFrequency)}
                          className="input-field"
                        >
                          <option value="daily">Diária</option>
                          <option value="weekly">Semanal</option>
                          <option value="monthly">Mensal</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Data inicial *
                        </label>
                        <input
                          type="date"
                          value={recStartDate}
                          onChange={(e) => setRecStartDate(e.target.value)}
                          className="input-field"
                          required
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Data final (opcional)
                        </label>
                        <input
                          type="date"
                          value={recEndDate}
                          onChange={(e) => setRecEndDate(e.target.value)}
                          className="input-field"
                        />
                      </div>
                    </div>

                    {frequency === 'weekly' && (
                      <div>
                        <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                          Dias da semana
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {WEEKDAY_SHORT_PT.map((label, idx) => {
                            const active = daysOfWeek.includes(idx);
                            return (
                              <button
                                key={label}
                                type="button"
                                onClick={() => toggleWeekday(idx)}
                                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                                  active
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {frequency === 'monthly' && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                            Dia do mês (1 a 31)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={dayOfMonth}
                            onChange={(e) => setDayOfMonth(Number(e.target.value))}
                            className="input-field"
                            required
                          />
                        </div>

                        {dayOfMonth >= 29 && (
                          <div>
                            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                              Em meses sem o dia {dayOfMonth}
                            </label>
                            <select
                              value={monthlyOverflow}
                              onChange={(e) =>
                                setMonthlyOverflow(e.target.value as MonthlyOverflowStrategy)
                              }
                              className="input-field"
                            >
                              <option value="last_valid_day">Usar último dia válido do mês</option>
                              <option value="skip_month">Pular meses sem esse dia</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <ReminderPicker reminders={reminders} onChange={setReminders} />
          </div>
        )}

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="btn-secondary" disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Salvando...' : editingItem ? 'Salvar alterações' : 'Criar tarefa'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
