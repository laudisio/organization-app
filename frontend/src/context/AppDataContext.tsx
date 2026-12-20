import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { BootstrapPayload, DEFAULT_TIMEZONE } from '@organization-app/shared';
import { ApiError, api } from '../services/api';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';

export interface FeedbackBanner {
  type: 'success' | 'error' | 'conflict';
  message: string;
}

interface AppDataContextValue {
  data: BootstrapPayload | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  feedback: FeedbackBanner | null;
  timezone: string;
  reload: () => Promise<void>;
  clearFeedback: () => void;
  runMutation: <T>(fn: () => Promise<T>, successMessage?: string) => Promise<T | null>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { session, signOut } = useAuth();
  const { setTheme } = useTheme();
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const reload = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const payload = await api.getBootstrap();
      setData(payload);
      if (payload.preferences?.theme) {
        setTheme(payload.preferences.theme);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setError(err.message);
        if (err.status === 401) signOut();
      } else {
        setError(err instanceof Error ? err.message : 'Erro ao carregar dados do servidor.');
      }
    } finally {
      setLoading(false);
    }
  }, [session, setTheme, signOut]);

  useEffect(() => {
    if (session) {
      reload();
    } else {
      setData(null);
      setError(null);
    }
  }, [session, reload]);

  const clearFeedback = useCallback(() => setFeedback(null), []);

  const runMutation = useCallback(
    async <T,>(fn: () => Promise<T>, successMessage?: string): Promise<T | null> => {
      setSaving(true);
      setFeedback(null);
      try {
        const result = await fn();
        await reload();
        if (successMessage) {
          setFeedback({ type: 'success', message: successMessage });
          setTimeout(() => {
            setFeedback((prev) => (prev?.message === successMessage ? null : prev));
          }, 4000);
        }
        return result;
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 409) {
          setFeedback({
            type: 'conflict',
            message: err.message,
          });
        } else {
          setFeedback({
            type: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'Não foi possível salvar a alteração. Tente novamente.',
          });
        }
        return null;
      } finally {
        setSaving(false);
      }
    },
    [reload],
  );

  const timezone = data?.preferences?.timezone || DEFAULT_TIMEZONE;

  return (
    <AppDataContext.Provider
      value={{
        data,
        loading,
        saving,
        error,
        feedback,
        timezone,
        reload,
        clearFeedback,
        runMutation,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData deve ser usado dentro de AppDataProvider');
  return ctx;
}
