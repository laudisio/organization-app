import React, { useState } from 'react';
import { KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { appConfig, isCognitoConfigured } from '../config';
import { useAuth } from '../context/AuthContext';
import { confirmPasswordReset, requestPasswordReset } from '../services/auth';

type LoginView = 'login' | 'new_password' | 'forgot_request' | 'forgot_confirm';

export function LoginPage() {
  const { signIn, finishNewPassword } = useAuth();
  const [view, setView] = useState<LoginView>('login');
  const [email, setEmail] = useState(
    !isCognitoConfigured && appConfig.localDevMode ? appConfig.localDevEmail : '',
  );
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const outcome = await signIn(email, password);
      if (outcome.status === 'new_password_required') {
        setView('new_password');
        setInfo('Este é seu primeiro acesso. Defina sua senha definitiva.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao entrar.');
    } finally {
      setBusy(false);
    }
  };

  const handleNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPass) {
      setError('As senhas não coincidem.');
      return;
    }
    setBusy(true);
    try {
      await finishNewPassword(newPassword);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao definir nova senha.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setInfo('Código de recuperação enviado para seu e-mail.');
      setView('forgot_confirm');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar recuperação.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPass) {
      setError('As senhas não coincidem.');
      return;
    }
    setBusy(true);
    try {
      await confirmPasswordReset(email, code, newPassword);
      setInfo('Senha redefinida com sucesso! Faça login com a nova senha.');
      setPassword('');
      setNewPassword('');
      setConfirmPass('');
      setCode('');
      setView('login');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao redefinir senha.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Organização Pessoal
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Acesso exclusivo para conta autorizada
          </p>
        </div>

        {!isCognitoConfigured && !appConfig.localDevMode && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>Configuração AWS pendente:</strong> defina as variáveis{' '}
            <code>VITE_COGNITO_USER_POOL_ID</code>, <code>VITE_COGNITO_CLIENT_ID</code> e{' '}
            <code>VITE_API_URL</code> no AWS Amplify (ou <code>VITE_LOCAL_DEV_MODE=true</code> para
            rodar localmente).
          </div>
        )}

        {!isCognitoConfigured && appConfig.localDevMode && (
          <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
            <strong>Modo local ativo:</strong> entre com o e-mail autorizado (
            <code>{appConfig.localDevEmail}</code>) e qualquer senha (mín. 4 caracteres).
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {info && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {info}
          </div>
        )}

        {view === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field pl-9"
                  placeholder="seu@email.com"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Senha
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pl-9"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'Entrando...' : 'Entrar'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfo(null);
                  setView('forgot_request');
                }}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Esqueci minha senha
              </button>
            </div>
          </form>
        )}

        {view === 'new_password' && (
          <form onSubmit={handleNewPassword} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Nova senha definitiva
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field"
                required
                minLength={10}
              />
              <p className="mt-1 text-xs text-slate-500">
                Mínimo 10 caracteres, com letra maiúscula, minúscula, número e símbolo.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Confirmar nova senha
              </label>
              <input
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'Salvando...' : 'Definir senha e entrar'}
            </button>
          </form>
        )}

        {view === 'forgot_request' && (
          <form onSubmit={handleForgotRequest} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                E-mail da conta
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'Enviando...' : 'Enviar código por e-mail'}
            </button>
            <button
              type="button"
              onClick={() => setView('login')}
              className="btn-secondary w-full"
            >
              Voltar ao login
            </button>
          </form>
        )}

        {view === 'forgot_confirm' && (
          <form onSubmit={handleForgotConfirm} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Código recebido por e-mail
              </label>
              <div className="relative">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="input-field pl-9"
                  required
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Nova senha
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field"
                required
                minLength={10}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Confirmar nova senha
              </label>
              <input
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'Redefinindo...' : 'Redefinir senha'}
            </button>
            <button
              type="button"
              onClick={() => setView('login')}
              className="btn-secondary w-full"
            >
              Cancelar
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-slate-400 dark:text-slate-500">
          Cadastro público desativado. Acesso protegido por Amazon Cognito e validação no backend.
        </p>
      </div>
    </div>
  );
}
