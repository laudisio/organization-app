import React, { useEffect, useState } from 'react';
import { Download, Mail, Plus, Save, Send, Trash2 } from 'lucide-react';
import {
  ThemePreference,
  WEEKDAY_NAMES_PT,
  formatDateTimeBR,
} from '@organization-app/shared';
import { useAppData } from '../context/AppDataContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';

const COMMON_TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Fortaleza',
  'America/Cuiaba',
  'America/Rio_Branco',
  'America/Noronha',
  'America/New_York',
  'Europe/Lisbon',
  'Europe/London',
  'UTC',
];

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function SettingsPage() {
  const { data, timezone, runMutation, saving } = useAppData();
  const { setTheme } = useTheme();
  const prefs = data?.preferences;

  const [themePref, setThemePref] = useState<ThemePreference>(prefs?.theme || 'system');
  const [tz, setTz] = useState(prefs?.timezone || 'America/Sao_Paulo');
  const [recipientEmail, setRecipientEmail] = useState(prefs?.recipientEmail || '');
  const [remindersEnabled, setRemindersEnabled] = useState(prefs?.remindersEnabled ?? true);
  const [defaultReminderTime, setDefaultReminderTime] = useState(
    prefs?.defaultReminderTime || '09:00',
  );
  const [reportEnabled, setReportEnabled] = useState(prefs?.weeklyReport.enabled ?? true);
  const [reportDay, setReportDay] = useState(prefs?.weeklyReport.dayOfWeek ?? 5);
  const [reportTime, setReportTime] = useState(prefs?.weeklyReport.time || '08:00');

  // Tag management
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('#2563eb');
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    if (!prefs) return;
    setThemePref(prefs.theme);
    setTz(prefs.timezone);
    setRecipientEmail(prefs.recipientEmail);
    setRemindersEnabled(prefs.remindersEnabled);
    setDefaultReminderTime(prefs.defaultReminderTime);
    setReportEnabled(prefs.weeklyReport.enabled);
    setReportDay(prefs.weeklyReport.dayOfWeek);
    setReportTime(prefs.weeklyReport.time);
  }, [prefs]);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setTheme(themePref);
    await runMutation(
      () =>
        api.updatePreferences({
          theme: themePref,
          timezone: tz,
          recipientEmail: recipientEmail.trim(),
          remindersEnabled,
          defaultReminderTime,
          weeklyReport: {
            ...prefs.weeklyReport,
            enabled: reportEnabled,
            dayOfWeek: reportDay,
            time: reportTime,
          },
          version: prefs.version,
        }),
      'Configurações salvas com sucesso.',
    );
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    const res = await runMutation(
      () => api.createTag({ name: newTagName.trim(), color: newTagColor }),
      'Etiqueta criada.',
    );
    if (res) setNewTagName('');
  };

  const handleDeleteTag = async (id: string) => {
    await runMutation(() => api.deleteTag(id), 'Etiqueta removida.');
  };

  const handleSendTestReport = async () => {
    await runMutation(
      () => api.sendTestWeeklyReport(),
      'Relatório semanal de teste enviado! (Em produção, chega via Amazon SES no e-mail configurado.)',
    );
  };

  const handleExportJson = async () => {
    setExportBusy(true);
    try {
      const json = await api.exportJson();
      triggerFileDownload(json, 'organizacao-dados.json', 'application/json;charset=utf-8');
    } finally {
      setExportBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setExportBusy(true);
    try {
      const csv = await api.exportTasksCsv();
      triggerFileDownload(csv, 'tarefas.csv', 'text/csv;charset=utf-8');
    } finally {
      setExportBusy(false);
    }
  };

  const recentJobs = (data?.reminderJobs ?? []).slice(-10).reverse();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Configurações
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Aparência, fuso horário, etiquetas, lembretes, relatório semanal e exportação de dados.
        </p>
      </div>

      <form onSubmit={handleSavePreferences} className="space-y-6">
        {/* Appearance & Timezone */}
        <section className="card space-y-4 p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Aparência e fuso horário
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Tema
              </label>
              <select
                value={themePref}
                onChange={(e) => setThemePref(e.target.value as ThemePreference)}
                className="input-field"
              >
                <option value="system">Acompanhar dispositivo (Sistema)</option>
                <option value="light">Claro</option>
                <option value="dark">Escuro</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Fuso horário
              </label>
              <select
                value={tz}
                onChange={(e) => setTz(e.target.value)}
                className="input-field"
              >
                {COMMON_TIMEZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Reminders & Weekly Report */}
        <section className="card space-y-4 p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <Mail className="h-4 w-4 text-blue-600" />
            Lembretes e relatório semanal por e-mail
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                E-mail destinatário
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                className="input-field"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Horário padrão de lembrete (itens sem hora)
              </label>
              <input
                type="time"
                value={defaultReminderTime}
                onChange={(e) => setDefaultReminderTime(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={remindersEnabled}
              onChange={(e) => setRemindersEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Ativar envio automático de lembretes por e-mail
          </label>

          <hr className="border-slate-200 dark:border-slate-800" />

          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={reportEnabled}
              onChange={(e) => setReportEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Ativar relatório semanal automático por e-mail
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Dia da semana do relatório
              </label>
              <select
                value={reportDay}
                onChange={(e) => setReportDay(Number(e.target.value))}
                className="input-field"
              >
                {WEEKDAY_NAMES_PT.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Horário do relatório ({tz})
              </label>
              <input
                type="time"
                value={reportTime}
                onChange={(e) => setReportTime(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleSendTestReport}
              className="btn-secondary"
              disabled={saving}
            >
              <Send className="h-4 w-4" />
              Enviar relatório de teste agora
            </button>

            <button type="submit" className="btn-primary" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </div>
        </section>
      </form>

      {/* Tags CRUD */}
      <section className="card space-y-4 p-5">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Etiquetas</h3>

        <form onSubmit={handleAddTag} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[180px]">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Nova etiqueta
            </label>
            <input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder="Ex.: Projetos"
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Cor
            </label>
            <input
              type="color"
              value={newTagColor}
              onChange={(e) => setNewTagColor(e.target.value)}
              className="h-9 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <button type="submit" className="btn-primary" disabled={saving}>
            <Plus className="h-4 w-4" />
            Adicionar
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {(data?.tags ?? []).map((tag) => (
            <div
              key={tag.id}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-3 pr-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: tag.color }} />
              <span>{tag.name}</span>
              <button
                type="button"
                onClick={() => handleDeleteTag(tag.id)}
                className="rounded-full p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                aria-label={`Remover etiqueta ${tag.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Export Data */}
      <section className="card space-y-3 p-5">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Exportação de dados
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Baixe uma cópia completa dos seus dados em JSON ou a planilha de tarefas em CSV.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="btn-secondary"
            disabled={exportBusy}
          >
            <Download className="h-4 w-4" />
            Exportar tudo (JSON)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn-secondary"
            disabled={exportBusy}
          >
            <Download className="h-4 w-4" />
            Exportar tarefas (CSV)
          </button>
        </div>
      </section>

      {/* Recent Reminder Logs */}
      <section className="card space-y-3 p-5">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Log recente de lembretes ({recentJobs.length})
        </h3>
        {recentJobs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nenhum lembrete agendado ou enviado até o momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3">Agendado para</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Tentativas / Erro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentJobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                      {j.itemTitle}
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                      {formatDateTimeBR(j.scheduledAtUtc, timezone)}
                    </td>
                    <td className="py-2 pr-3 font-semibold">{j.status}</td>
                    <td className="py-2 text-slate-500">
                      {j.attempts}/{j.maxAttempts}
                      {j.lastError ? ` · ${j.lastError}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
