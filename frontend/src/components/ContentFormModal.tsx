import React, { useEffect, useState } from 'react';
import { ContentItem, ContentKind, ContentStatus } from '@organization-app/shared';
import { useAppData } from '../context/AppDataContext';
import { api } from '../services/api';
import { Modal } from './Modal';

interface ContentFormModalProps {
  open: boolean;
  onClose: () => void;
  editingItem?: ContentItem | null;
}

const KIND_OPTIONS: Array<{ value: ContentKind; label: string }> = [
  { value: 'filme', label: 'Filme' },
  { value: 'serie', label: 'Série' },
  { value: 'outro', label: 'Outro' },
];

const STATUS_OPTIONS: Array<{ value: ContentStatus; label: string }> = [
  { value: 'pendente', label: 'Quero assistir' },
  { value: 'assistindo', label: 'Assistindo' },
  { value: 'concluido', label: 'Concluído' },
];

export function ContentFormModal({ open, onClose, editingItem }: ContentFormModalProps) {
  const { runMutation, saving } = useAppData();

  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ContentKind>('filme');
  const [status, setStatus] = useState<ContentStatus>('pendente');
  const [platform, setPlatform] = useState('');
  const [progressNote, setProgressNote] = useState('');
  const [notes, setNotes] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    if (editingItem) {
      setTitle(editingItem.title);
      setKind(editingItem.kind);
      setStatus(editingItem.status);
      setPlatform(editingItem.platform ?? '');
      setProgressNote(editingItem.progressNote ?? '');
      setNotes(editingItem.notes ?? '');
      setShowMoreOptions(
        Boolean(editingItem.platform || editingItem.progressNote || editingItem.notes),
      );
    } else {
      setTitle('');
      setKind('filme');
      setStatus('pendente');
      setPlatform('');
      setProgressNote('');
      setNotes('');
      setShowMoreOptions(false);
    }
  }, [open, editingItem]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!title.trim()) {
      setLocalError('Informe o título.');
      return;
    }

    const payload = {
      title: title.trim(),
      kind,
      status,
      platform: platform.trim() || undefined,
      progressNote: progressNote.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    if (editingItem) {
      const res = await runMutation(
        () => api.updateContent(editingItem.id, { ...payload, version: editingItem.version }),
        'Conteúdo atualizado!',
      );
      if (res !== null) onClose();
    } else {
      const res = await runMutation(() => api.createContent(payload), 'Conteúdo adicionado!');
      if (res !== null) onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? 'Editar conteúdo' : 'Novo conteúdo'}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {localError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {localError}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Título *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Interestelar, Breaking Bad..."
            className="input-field"
            autoFocus
            required
          />
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Tipo
          </span>
          <div className="grid grid-cols-3 gap-2">
            {KIND_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setKind(opt.value)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  kind === opt.value
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Status
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ContentStatus)}
            className="input-field"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowMoreOptions((v) => !v)}
          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
        >
          {showMoreOptions ? '− Menos opções' : '+ Mais opções (onde assistir, episódio, notas)'}
        </button>

        {showMoreOptions && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Onde assistir
              </label>
              <input
                type="text"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                placeholder="Ex.: Netflix, Prime Video, Max, Cinema"
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Onde parei / Episódio
              </label>
              <input
                type="text"
                value={progressNote}
                onChange={(e) => setProgressNote(e.target.value)}
                placeholder="Ex.: T2 E4, 45 min"
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Observações / Nota
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Indicação, comentários ou nota pessoal..."
                className="input-field"
              />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="btn-secondary" disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Salvando...' : editingItem ? 'Salvar alterações' : 'Adicionar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
