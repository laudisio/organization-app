import { useState } from 'react';
import { Layout, NavSection } from './components/Layout';
import { TaskFormModal } from './components/TaskFormModal';
import { AppDataProvider, useAppData } from './context/AppDataContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { CalendarPage } from './pages/CalendarPage';
import { ContentPage } from './pages/ContentPage';
import { DashboardPage } from './pages/DashboardPage';
import { GoalsPage } from './pages/GoalsPage';
import { HistoryPage } from './pages/HistoryPage';
import { LoginPage } from './pages/LoginPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';

function getInitialSectionFromPath(): NavSection {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/painel')) return 'painel';
  if (path.startsWith('/metas')) return 'metas';
  if (path.startsWith('/conteudo')) return 'conteudo';
  if (path.startsWith('/calendario')) return 'calendario';
  if (path.startsWith('/historico')) return 'historico';
  if (path.startsWith('/configuracoes')) return 'configuracoes';
  return 'tarefas';
}

function AuthenticatedApp() {
  const { data, loading, error, reload } = useAppData();
  const [section, setSection] = useState<NavSection>(getInitialSectionFromPath);
  const [tasksInitialView, setTasksInitialView] = useState<'pending' | 'completed'>('pending');
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);

  const handleSelectSection = (
    next: NavSection,
    options?: { tasksView?: 'pending' | 'completed' },
  ) => {
    if (options?.tasksView) {
      setTasksInitialView(options.tasksView);
    } else if (next === 'tarefas') {
      setTasksInitialView('pending');
    }
    setSection(next);
    const nextPath = next === 'tarefas' ? '/' : `/${next}`;
    if (window.location.pathname !== nextPath) {
      window.history.replaceState(null, '', nextPath);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Carregando seus dados...
        </p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="card max-w-md space-y-4 p-6 text-center">
          <h2 className="text-lg font-semibold text-red-600 dark:text-red-400">
            Não foi possível carregar os dados
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{error}</p>
          <button type="button" onClick={() => reload()} className="btn-primary">
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  return (
    <Layout
      activeSection={section}
      onSelectSection={handleSelectSection}
      onQuickAddTask={() => setQuickTaskOpen(true)}
    >
      {section === 'tarefas' && <TasksPage initialViewMode={tasksInitialView} />}
      {section === 'painel' && <DashboardPage onNavigate={handleSelectSection} />}
      {section === 'metas' && <GoalsPage />}
      {section === 'conteudo' && <ContentPage />}
      {section === 'calendario' && <CalendarPage />}
      {section === 'historico' && <HistoryPage />}
      {section === 'configuracoes' && <SettingsPage />}

      <TaskFormModal
        open={quickTaskOpen}
        onClose={() => setQuickTaskOpen(false)}
        tags={data?.tags ?? []}
      />
    </Layout>
  );
}

function AuthGate() {
  const { session, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-500">Verificando sessão...</p>
      </div>
    );
  }
  if (!session) return <LoginPage />;
  return <AuthenticatedApp />;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppDataProvider>
          <AuthGate />
        </AppDataProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
export default App;
