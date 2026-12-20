import type { APIGatewayProxyEventV2 } from 'aws-lambda';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export interface AuthenticatedUser {
  sub: string;
  email: string;
}

interface JwtAuthorizerContext {
  jwt?: {
    claims?: Record<string, string | number | boolean | string[]>;
  };
}

/**
 * Enforces exclusive single-user access in the backend.
 * In AWS, API Gateway HTTP API JWT Authorizer verifies the Cognito JWT signature,
 * issuer, audience, and expiration before invoking Lambda. This guard additionally
 * verifies that the authenticated email matches ALLOWED_EMAIL.
 */
export function authorizeRequest(
  event: APIGatewayProxyEventV2,
  allowedEmail: string,
  options?: { allowLocalDevToken?: boolean },
): AuthenticatedUser {
  const normalizedAllowed = allowedEmail.trim().toLowerCase();
  if (!normalizedAllowed) {
    throw new HttpError(500, 'Configuração de usuário autorizado ausente no servidor.', 'CONFIG_ERROR');
  }

  const authorizer = (event.requestContext as unknown as { authorizer?: JwtAuthorizerContext })
    ?.authorizer;
  const claims = authorizer?.jwt?.claims;

  if (claims) {
    const emailClaim = String(claims.email ?? '').trim().toLowerCase();
    const subClaim = String(claims.sub ?? '').trim();
    const tokenUse = String(claims.token_use ?? '');
    const emailVerified = claims.email_verified;

    if (!subClaim || !emailClaim) {
      throw new HttpError(401, 'Token de autenticação inválido ou incompleto.', 'INVALID_TOKEN');
    }
    if (tokenUse && tokenUse !== 'id' && tokenUse !== 'access') {
      throw new HttpError(401, 'Tipo de token não autorizado.', 'INVALID_TOKEN_USE');
    }
    if (emailVerified === false || emailVerified === 'false') {
      throw new HttpError(403, 'E-mail do usuário ainda não verificado.', 'EMAIL_NOT_VERIFIED');
    }
    if (emailClaim !== normalizedAllowed) {
      throw new HttpError(
        403,
        'Acesso negado. Este aplicativo é de uso exclusivo do usuário autorizado.',
        'USER_NOT_ALLOWED',
      );
    }
    return { sub: subClaim, email: emailClaim };
  }

  // Local development fallback (strictly disabled in AWS production)
  if (options?.allowLocalDevToken) {
    const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match) {
      const token = match[1].trim();
      if (token.startsWith('local-dev:')) {
        const email = token.slice('local-dev:'.length).trim().toLowerCase();
        if (email !== normalizedAllowed) {
          throw new HttpError(
            403,
            'Acesso negado. Este aplicativo é de uso exclusivo do usuário autorizado.',
            'USER_NOT_ALLOWED',
          );
        }
        return { sub: 'local-dev-user', email };
      }
    }
  }

  throw new HttpError(401, 'Autenticação obrigatória. Faça login para continuar.', 'UNAUTHORIZED');
}
