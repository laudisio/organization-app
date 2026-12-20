import React, { useEffect, useState } from 'react';
import {
  CalendarEvent,
  ReminderConfig,
  Tag,
  getTodayDateStr,
} from '@organization-app/shared';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';
import { Modal } from './Modal';
import { ReminderPicker } from './ReminderPicker';

const EVENT_COLORS = [
  '#2563eb',
  '#7c3aed',
  '#e11d48',
  '#16a34a',
  '#d97706',
  '#0891b2',
  '#4f46e5',
];

export function EventFormModal({
  open,
  onClose,
  editingEvent,
  tags,
  defaultDate,
}: {
  open: boolean;
  onClose: () => void;
  editingEvent?: CalendarEvent | null;
  tags: Tag[];
  defaultDate?: string;
}) {
  const { timezone, runMutation, saving } = useAppData();
  const todayStr = getTodayDateStr(timezone);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [allDay, setAllDay] = useState(true);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [color, setColor] = useState(EVENT_COLORS[0]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [reminders, setReminders] = useState<ReminderConfig[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editingEvent) {
      setTitle(editingEvent.title);
      setDescription(editingEvent.description || '');
      setStartDate(editingEvent.startDate);
      setEndDate(editingEvent.endDate);
      setAllDay(editingEvent.allDay);
      setStartTime(editingEvent.startTime || '09:00');
      setEndTime(editingEvent.endTime || '10:00');
      setColor(editingEvent.color || EVENT_COLORS[0]);
      setTagIds(editingEvent.tagIds);
      setReminders(editingEvent.reminders || []);
    } else {
      const base = defaultDate || todayStr;
      setTitle('');
      setDescription('');
      setStartDate(base);
      setEndDate(base);
      setAllDay(true);
      setStartTime('09:00');
      setEndTime('10:00');
      setColor(EVENT_COLORS[0]);
      setTagIds([]);
      setReminders([]);
    }
  }, [open, editingEvent, defaultDate, todayStr]);

  const toggleTag = (id: string) => {
    setTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Informe o título do evento.');
      return;
    }
    if (endDate < startDate) {
      setFormError('A data final não pode ser anterior à data inicial.');
      return;
    }
    if (!allDay && startDate === endDate && endTime < startTime) {
      setFormError('O horário final não pode ser anterior ao horário inicial.');
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim() || undefined,
      startDate,
      endDate,
      allDay,
      startTime: allDay ? undefined : startTime,
      endTime: allDay ? undefined : endTime,
      color,
      tagIds,
      reminders,
    };

    if (editingEvent) {
      const res = await runMutation(
        () => api.updateEvent(editingEvent.id, { ...payload, version: editingEvent.version }),
        'Evento atualizado com sucesso.',
      );
      if (res) onClose();
    } else {
      const res = await runMutation(
        () => api.createEvent(payload),
        'Evento criado com sucesso.',
      );
      if (res) onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingEvent ? 'Editar evento' : 'Novo evento'}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {formError}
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
            placeholder="Ex.: Viagem de férias"
            className="input-field"
            required
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Descrição
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="input-field"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Data inicial (incluída) *
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
              className="input-field"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Data final (incluída) *
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              min={startDate}
              className="input-field"
              required
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
          <input
            type="checkbox"
            checked={allDay}
            onChange={(e) => setAllDay(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600"
          />
          Dia inteiro
        </label>

        {!allDay && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Horário inicial
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Horário final
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Cor no calendário
          </label>
          <div className="flex flex-wrap gap-2">
            {EVENT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-7 w-7 rounded-full transition ${
                  color === c ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white' : ''
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Selecionar cor ${c}`}
              />
            ))}
          </div>
        </div>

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

        <ReminderPicker reminders={reminders} onChange={setReminders} />

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="btn-secondary" disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Salvando...' : editingEvent ? 'Salvar alterações' : 'Criar evento'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
