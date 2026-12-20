import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { createApiHandler } from '../handlers/api.js';
import { MemoryEmailSender } from '../services/emailSender.js';
import { OrganizationService } from '../services/organizationService.js';
import { ReminderService } from '../services/reminderService.js';
import { WeeklyReportService } from '../services/weeklyReportService.js';
import { MemoryRepository } from '../storage/memoryRepository.js';

function makeEvent(params: {
  method?: string;
  path?: string;
  claims?: Record<string, unknown>;
  authHeader?: string;
}): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: `${params.method || 'GET'} ${params.path || '/bootstrap'}`,
    rawPath: params.path || '/bootstrap',
    rawQueryString: '',
    headers: params.authHeader ? { authorization: params.authHeader } : {},
    requestContext: {
      http: { method: params.method || 'GET', path: params.path || '/bootstrap' },
      ...(params.claims
        ? {
            authorizer: {
              jwt: {
                claims: params.claims,
              },
            },
          }
        : {}),
    },
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEventV2;
}

function buildTestHandler(allowLocalDevToken = false) {
  const repo = new MemoryRepository();
  const email = new MemoryEmailSender();
  const reminders = new ReminderService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const reports = new WeeklyReportService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const service = new OrganizationService(repo, reminders, reports, 'rafalau2202@gmail.com');
  return createApiHandler({
    repo,
    service,
    allowedEmail: 'rafalau2202@gmail.com',
    allowLocalDevToken,
  });
}

describe('Autenticação exclusiva e guarda de usuário único no backend', () => {
  it('bloqueia acesso sem autenticação com 401', async () => {
    const handler = buildTestHandler(false);
    const res = (await handler(makeEvent({ path: '/bootstrap' }))) as APIGatewayProxyStructuredResultV2;
    expect(res.statusCode).toBe(401);
  });

  it('bloqueia outro usuário mesmo com JWT válido do Cognito (403)', async () => {
    const handler = buildTestHandler(false);
    const res = (await handler(
      makeEvent({
        path: '/bootstrap',
        claims: {
          sub: 'other-user-sub',
          email: 'invasor@example.com',
          email_verified: 'true',
          token_use: 'id',
        },
      }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(res.statusCode).toBe(403);
    expect(res.body).toContain('USER_NOT_ALLOWED');
  });

  it('bloqueia e-mail não verificado (403)', async () => {
    const handler = buildTestHandler(false);
    const res = (await handler(
      makeEvent({
        path: '/bootstrap',
        claims: {
          sub: 'user-1',
          email: 'rafalau2202@gmail.com',
          email_verified: 'false',
          token_use: 'id',
        },
      }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(res.statusCode).toBe(403);
  });

  it('permite acesso ao usuário exclusivo autorizado (case-insensitive)', async () => {
    const handler = buildTestHandler(false);
    const res = (await handler(
      makeEvent({
        path: '/me',
        claims: {
          sub: 'owner-sub',
          email: 'RAFALAU2202@GMAIL.COM',
          email_verified: 'true',
          token_use: 'id',
        },
      }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body || '{}').user.email).toBe('rafalau2202@gmail.com');
  });

  it('rejeita token local-dev quando LOCAL_DEV_MODE está desativado (produção)', async () => {
    const handler = buildTestHandler(false);
    const res = (await handler(
      makeEvent({
        path: '/bootstrap',
        authHeader: 'Bearer local-dev:rafalau2202@gmail.com',
      }),
    )) as APIGatewayProxyStructuredResultV2;
    expect(res.statusCode).toBe(401);
  });
});
