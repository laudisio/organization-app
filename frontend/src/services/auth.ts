import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  CognitoUserSession,
} from 'amazon-cognito-identity-js';
import { appConfig, isCognitoConfigured } from '../config';

export interface AuthSession {
  email: string;
  idToken: string;
  isLocalDev: boolean;
}

export type SignInOutcome =
  | { status: 'authenticated'; session: AuthSession }
  | { status: 'new_password_required'; email: string };

const LOCAL_SESSION_KEY = 'org_app_local_session_v1';

let pendingChallengeUser: CognitoUser | null = null;

function getUserPool(): CognitoUserPool {
  if (!isCognitoConfigured) {
    throw new Error(
      'Amazon Cognito não configurado. Defina VITE_COGNITO_USER_POOL_ID e VITE_COGNITO_CLIENT_ID.',
    );
  }
  return new CognitoUserPool({
    UserPoolId: appConfig.cognitoUserPoolId,
    ClientId: appConfig.cognitoClientId,
  });
}

function mapCognitoError(err: unknown): string {
  const code = (err as { code?: string; name?: string })?.code || (err as { name?: string })?.name;
  switch (code) {
    case 'NotAuthorizedException':
      return 'E-mail ou senha incorretos.';
    case 'UserNotFoundException':
      return 'Usuário não autorizado.';
    case 'InvalidPasswordException':
      return 'A senha não atende aos requisitos mínimos de segurança (mínimo 10 caracteres, maiúscula, minúscula, número e símbolo).';
    case 'CodeMismatchException':
      return 'Código de verificação inválido.';
    case 'ExpiredCodeException':
      return 'Código expirado. Solicite um novo código.';
    case 'LimitExceededException':
      return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
    default:
      return err instanceof Error ? err.message : 'Falha na autenticação.';
  }
}

export async function getCurrentSession(): Promise<AuthSession | null> {
  if (!isCognitoConfigured && appConfig.localDevMode) {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  }

  if (!isCognitoConfigured) return null;

  const pool = getUserPool();
  const user = pool.getCurrentUser();
  if (!user) return null;

  return new Promise((resolve) => {
    user.getSession((err: Error | null, session: CognitoUserSession | null) => {
      if (err || !session || !session.isValid()) {
        resolve(null);
        return;
      }
      const idToken = session.getIdToken().getJwtToken();
      const email = String(session.getIdToken().payload.email || user.getUsername());
      resolve({ email, idToken, isLocalDev: false });
    });
  });
}

export async function signInWithEmailPassword(
  email: string,
  password: string,
): Promise<SignInOutcome> {
  const normalized = email.trim().toLowerCase();

  if (!isCognitoConfigured && appConfig.localDevMode) {
    if (!password || password.length < 4) {
      throw new Error('Informe uma senha válida para o modo local.');
    }
    const session: AuthSession = {
      email: normalized,
      idToken: `local-dev:${normalized}`,
      isLocalDev: true,
    };
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(session));
    return { status: 'authenticated', session };
  }

  const pool = getUserPool();
  const user = new CognitoUser({ Username: normalized, Pool: pool });
  const authDetails = new AuthenticationDetails({
    Username: normalized,
    Password: password,
  });

  return new Promise((resolve, reject) => {
    user.authenticateUser(authDetails, {
      onSuccess: (session) => {
        pendingChallengeUser = null;
        const idToken = session.getIdToken().getJwtToken();
        const userEmail = String(session.getIdToken().payload.email || normalized);
        resolve({
          status: 'authenticated',
          session: { email: userEmail, idToken, isLocalDev: false },
        });
      },
      onFailure: (err) => {
        reject(new Error(mapCognitoError(err)));
      },
      newPasswordRequired: () => {
        pendingChallengeUser = user;
        resolve({ status: 'new_password_required', email: normalized });
      },
    });
  });
}

export async function completeNewPassword(newPassword: string): Promise<AuthSession> {
  if (!pendingChallengeUser) {
    throw new Error('Sessão de alteração de senha expirada. Faça login novamente.');
  }
  const user = pendingChallengeUser;
  return new Promise((resolve, reject) => {
    user.completeNewPasswordChallenge(
      newPassword,
      {},
      {
        onSuccess: (session) => {
          pendingChallengeUser = null;
          const idToken = session.getIdToken().getJwtToken();
          const email = String(session.getIdToken().payload.email || user.getUsername());
          resolve({ email, idToken, isLocalDev: false });
        },
        onFailure: (err) => {
          reject(new Error(mapCognitoError(err)));
        },
      },
    );
  });
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (!isCognitoConfigured) {
    throw new Error('A recuperação de senha por e-mail requer o Amazon Cognito configurado.');
  }
  const pool = getUserPool();
  const user = new CognitoUser({ Username: email.trim().toLowerCase(), Pool: pool });
  return new Promise((resolve, reject) => {
    user.forgotPassword({
      onSuccess: () => resolve(),
      onFailure: (err) => reject(new Error(mapCognitoError(err))),
    });
  });
}

export async function confirmPasswordReset(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  if (!isCognitoConfigured) {
    throw new Error('A recuperação de senha por e-mail requer o Amazon Cognito configurado.');
  }
  const pool = getUserPool();
  const user = new CognitoUser({ Username: email.trim().toLowerCase(), Pool: pool });
  return new Promise((resolve, reject) => {
    user.confirmPassword(code.trim(), newPassword, {
      onSuccess: () => resolve(),
      onFailure: (err) => reject(new Error(mapCognitoError(err))),
    });
  });
}

export function signOutUser(): void {
  localStorage.removeItem(LOCAL_SESSION_KEY);
  pendingChallengeUser = null;
  if (isCognitoConfigured) {
    const pool = getUserPool();
    pool.getCurrentUser()?.signOut();
  }
}
