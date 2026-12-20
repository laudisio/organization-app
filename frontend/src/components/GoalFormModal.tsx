import React, { useEffect, useState } from 'react';
import {
  Goal,
  GoalStatus,
  ReminderConfig,
  Tag,
  addDays,
  getTodayDateStr,
} from '@organization-app/shared';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';
import { Modal } from './Modal';
import { ReminderPicker } from './ReminderPicker';

export function GoalFormModal({
  open,
  onClose,
  editingGoal,
  tags,
}: {
  open: boolean;
  onClose: () => void;
  editingGoal?: Goal | null;
  tags: Tag[];
}) {
  const { timezone, runMutation, saving } = useAppData();
  const todayStr = getTodayDateStr(timezone);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState(todayStr);
  const [deadline, setDeadline] = useState(addDays(todayStr, 30));
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<GoalStatus>('nao_iniciada');
  const [notes, setNotes] = useState('');
  const [reminders, setReminders] = useState<ReminderConfig[]>([]);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editingGoal) {
      setTitle(editingGoal.title);
      setDescription(editingGoal.description || '');
      setTagIds(editingGoal.tagIds);
      setStartDate(editingGoal.startDate);
      setDeadline(editingGoal.deadline);
      setProgress(editingGoal.progress);
      setStatus(editingGoal.status);
      setNotes(editingGoal.notes || '');
      setReminders(editingGoal.reminders || []);
      setShowMoreOptions(
        Boolean(editingGoal.description || editingGoal.notes || editingGoal.reminders?.length),
      );
    } else {
      setTitle('');
      setDescription('');
      setTagIds([]);
      setStartDate(todayStr);
      setDeadline(addDays(todayStr, 30));
      setProgress(0);
      setStatus('nao_iniciada');
      setNotes('');
      setReminders([]);
      setShowMoreOptions(false);
    }
  }, [open, editingGoal, todayStr]);

  const toggleTag = (id: string) => {
    setTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Informe o título da meta.');
      return;
    }
    if (deadline < startDate) {
      setFormError('O prazo final não pode ser anterior à data de início.');
      return;
    }
    if (progress < 0 || progress > 100) {
      setFormError('O percentual deve estar entre 0% e 100%.');
      return;
    }

    if (editingGoal) {
      const res = await runMutation(
        () =>
          api.updateGoal(editingGoal.id, {
            title: title.trim(),
            description: description.trim(),
            tagIds,
            startDate,
            deadline,
            progress,
            status,
            notes: notes.trim(),
            reminders,
            version: editingGoal.version,
          }),
        'Meta atualizada com sucesso.',
      );
      if (res) onClose();
    } else {
      const res = await runMutation(
        () =>
          api.createGoal({
            title: title.trim(),
            description: description.trim() || undefined,
            tagIds,
            startDate,
            deadline,
            progress,
            status,
            notes: notes.trim() || undefined,
            reminders,
          }),
        'Meta criada com sucesso.',
      );
      if (res) onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingGoal ? 'Editar meta' : 'Nova meta'}
      maxWidthClass="max-w-2xl"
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
            placeholder="Ex.: Concluir curso de inglês B2"
            className="input-field"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Prazo final *
            </label>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="input-field"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Progresso: {progress}%
            </label>
            <input
              type="range"
              min={0}
              max={100}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="mt-2 w-full accent-blue-600"
            />
          </div>
        </div>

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
            : '+ Mais opções (descrição, data de início e lembretes)'}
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
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Data de início
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-field"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as GoalStatus)}
                  className="input-field"
                >
                  <option value="nao_iniciada">Não iniciada</option>
                  <option value="em_andamento">Em andamento</option>
                  <option value="pausada">Pausada</option>
                  <option value="concluida">Concluída</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Observações
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="input-field"
              />
            </div>

            <ReminderPicker reminders={reminders} onChange={setReminders} />
          </div>
        )}

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="btn-secondary" disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Salvando...' : editingGoal ? 'Salvar alterações' : 'Criar meta'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function GoalProgressModal({
  goal,
  onClose,
}: {
  goal: Goal | null;
  onClose: () => void;
}) {
  const { runMutation, saving } = useAppData();
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (goal) {
      setProgress(goal.progress);
      setNote('');
    }
  }, [goal]);

  if (!goal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await runMutation(
      () =>
        api.updateGoalProgress(goal.id, {
          progress,
          note: note.trim() || undefined,
          version: goal.version,
        }),
      progress >= 100
        ? 'Meta concluída (100%) e registrada no histórico!'
        : `Progresso atualizado para ${progress}%.`,
    );
    if (res) onClose();
  };

  return (
    <Modal
      open={Boolean(goal)}
      onClose={onClose}
      title={`Atualizar progresso: ${goal.title}`}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-300">Novo percentual</span>
            <span className="text-lg font-bold text-blue-600 dark:text-blue-400">{progress}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={progress}
            onChange={(e) => setProgress(Number(e.target.value))}
            className="w-full accent-blue-600"
          />
          <input
            type="number"
            min={0}
            max={100}
            value={progress}
            onChange={(e) =>
              setProgress(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
            }
            className="input-field mt-2 w-28"
            aria-label="Percentual numérico"
          />
          {progress === 100 && (
            <p className="mt-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Ao atingir 100%, a meta será marcada como concluída automaticamente.
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
            Observação (opcional)
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="O que avançou desde a última atualização?"
            className="input-field"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary" disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Salvando...' : 'Registrar progresso'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
