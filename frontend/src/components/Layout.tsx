import React from 'react';
import {
  Calendar,
  CheckSquare,
  Film,
  History,
  LayoutDashboard,
  LogOut,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  Target,
} from 'lucide-react';
import { ThemePreference } from '@organization-app/shared';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';

export type NavSection =
  | 'tarefas'
  | 'painel'
  | 'metas'
  | 'conteudo'
  | 'calendario'
  | 'historico'
  | 'configuracoes';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'tarefas', label: 'Tarefas', icon: CheckSquare },
  { id: 'painel', label: 'Painel', icon: LayoutDashboard },
  { id: 'metas', label: 'Metas', icon: Target },
  { id: 'conteudo', label: 'Conteúdo', icon: Film },
  { id: 'calendario', label: 'Calendário', mobileLabel: 'Agenda', icon: Calendar },
  { id: 'historico', label: 'Histórico', icon: History },
  { id: 'configuracoes', label: 'Configurações', mobileLabel: 'Config.', icon: Settings },
];

export function Layout({
  activeSection,
  onSelectSection,
  onQuickAddTask,
  children,
}: {
  activeSection: NavSection;
  onSelectSection: (s: NavSection) => void;
  onQuickAddTask: () => void;
  children: React.ReactNode;
}) {
  const { session, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const { feedback, clearFeedback, reload, saving, loading, data } = useAppData();

  const cycleTheme = async () => {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    if (data?.preferences) {
      try {
        await api.updatePreferences({ theme: next, version: data.preferences.version });
      } catch {
        // local preference already saved; next reload syncs
      }
    }
  };

  const themeLabel =
    theme === 'light' ? 'Tema claro' : theme === 'dark' ? 'Tema escuro' : 'Tema do sistema';
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Organização Pessoal
            </h1>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {session?.email}
            </p>
          </div>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={onQuickAddTask}
            className="btn-primary w-full justify-center"
          >
            <Plus className="h-4 w-4" />
            Nova tarefa
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={cycleTheme}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <ThemeIcon className="h-4 w-4" aria-hidden="true" />
            {themeLabel}
          </button>
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sair
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-0">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95 lg:hidden">
          <div>
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              Organização Pessoal
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => reload()}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Sincronizar dados"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={cycleTheme}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label={themeLabel}
            >
              <ThemeIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
              aria-label="Sair"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Local Dev Warning Banner */}
        {session?.isLocalDev && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>Modo de desenvolvimento local:</strong> conectado à API local (sem Amazon
            Cognito/SES reais). Para produção, configure o AWS SAM + Amplify conforme o guia.
          </div>
        )}

        {/* Saving / Feedback Bar */}
        {(saving || feedback) && (
          <div className="px-4 pt-3 lg:px-8">
            {saving && (
              <div
                role="status"
                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200"
              >
                Salvando alterações no servidor...
              </div>
            )}
            {!saving && feedback && (
              <div
                role="alert"
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
                  feedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200'
                }`}
              >
                <span>{feedback.message}</span>
                <div className="flex items-center gap-2">
                  {feedback.type === 'conflict' && (
                    <button
                      type="button"
                      onClick={() => {
                        clearFeedback();
                        reload();
                      }}
                      className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Recarregar dados
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearFeedback}
                    className="text-xs underline opacity-80 hover:opacity-100"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 lg:px-8 lg:py-7">
          {children}
        </main>
      </div>

      {/* Mobile Floating Action Button (Quick Add Task) */}
      <button
        type="button"
        onClick={onQuickAddTask}
        className="fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-13 w-13 items-center justify-center rounded-full bg-blue-600 p-3.5 text-white shadow-lg transition hover:bg-blue-700 lg:hidden"
        aria-label="Adicionar nova tarefa"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 px-0.5 py-3 text-[10px] font-medium ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="max-w-full truncate">{item.mobileLabel ?? item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
