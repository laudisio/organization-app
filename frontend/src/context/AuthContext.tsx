import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AuthSession,
  SignInOutcome,
  completeNewPassword,
  getCurrentSession,
  signInWithEmailPassword,
  signOutUser,
} from '../services/auth';

interface AuthContextValue {
  session: AuthSession | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<SignInOutcome>;
  finishNewPassword: (newPassword: string) => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getCurrentSession()
      .then((s) => setSession(s))
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const outcome = await signInWithEmailPassword(email, password);
    if (outcome.status === 'authenticated') {
      setSession(outcome.session);
    }
    return outcome;
  }, []);

  const finishNewPassword = useCallback(async (newPassword: string) => {
    const nextSession = await completeNewPassword(newPassword);
    setSession(nextSession);
  }, []);

  const signOut = useCallback(() => {
    signOutUser();
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, signIn, finishNewPassword, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
