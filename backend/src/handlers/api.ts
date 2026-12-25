import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { HttpError, authorizeRequest } from '../auth.js';
import { loadConfig } from '../config.js';
import { MemoryEmailSender, SesEmailSender } from '../services/emailSender.js';
import { OrganizationService } from '../services/organizationService.js';
import { ReminderService } from '../services/reminderService.js';
import { WeeklyReportService } from '../services/weeklyReportService.js';
import { DynamoRepository, OrganizationRepository } from '../storage/repository.js';

let cachedService: OrganizationService | null = null;

function getDefaultService(): OrganizationService {
  if (cachedService) return cachedService;
  const cfg = loadConfig();
  const repo = new DynamoRepository(cfg.tableName, cfg.awsRegion);
  const emailSender = cfg.localDevMode
    ? new MemoryEmailSender()
    : new SesEmailSender(cfg.awsRegion);
  const reminderService = new ReminderService(repo, emailSender, cfg.appBaseUrl, cfg.sesFromEmail);
  const weeklyReportService = new WeeklyReportService(
    repo,
    emailSender,
    cfg.appBaseUrl,
    cfg.sesFromEmail,
  );
  cachedService = new OrganizationService(
    repo,
    reminderService,
    weeklyReportService,
    cfg.allowedEmail,
  );
  return cachedService;
}

export function createApiHandler(deps?: {
  repo?: OrganizationRepository;
  service?: OrganizationService;
  allowedEmail?: string;
  allowLocalDevToken?: boolean;
}) {
  const cfg = loadConfig();
  const allowedEmail = deps?.allowedEmail ?? cfg.allowedEmail;
  const allowLocalDevToken = deps?.allowLocalDevToken ?? cfg.localDevMode;

  return async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
    const method = event.requestContext.http.method.toUpperCase();
    const stage = event.requestContext.stage;
    let rawPath = event.rawPath || '/';
    if (stage && stage !== '$default' && (rawPath === `/${stage}` || rawPath.startsWith(`/${stage}/`))) {
      rawPath = rawPath.slice(stage.length + 1) || '/';
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };

    if (method === 'OPTIONS') {
      return { statusCode: 204, headers };
    }

    if (method === 'GET' && rawPath === '/health') {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ status: 'ok', service: 'organization-app-api' }),
      };
    }

    try {
      const user = authorizeRequest(event, allowedEmail, { allowLocalDevToken });
      const service = deps?.service ?? getDefaultService();

      const parseBody = <T>(): T => {
        if (!event.body) return {} as T;
        try {
          return JSON.parse(event.body) as T;
        } catch {
          throw new HttpError(400, 'Corpo da requisição JSON inválido.');
        }
      };

      // GET /me
      if (method === 'GET' && rawPath === '/me') {
        return { statusCode: 200, headers, body: JSON.stringify({ user }) };
      }

      // GET /bootstrap
      if (method === 'GET' && rawPath === '/bootstrap') {
        const data = await service.getBootstrap();
        return { statusCode: 200, headers, body: JSON.stringify(data) };
      }

      // Tasks
      if (method === 'POST' && rawPath === '/tasks') {
        const created = await service.createTask(parseBody());
        return { statusCode: 201, headers, body: JSON.stringify(created) };
      }

      const taskOccMatch = rawPath.match(/^\/tasks\/([^/]+)\/occurrences\/(\d{4}-\d{2}-\d{2})$/);
      if (taskOccMatch && (method === 'PUT' || method === 'PATCH')) {
        const [, taskId, occDate] = taskOccMatch;
        const occ = await service.upsertOccurrence(decodeURIComponent(taskId), occDate, parseBody());
        return { statusCode: 200, headers, body: JSON.stringify(occ) };
      }

      const taskMatch = rawPath.match(/^\/tasks\/([^/]+)$/);
      if (taskMatch) {
        const taskId = decodeURIComponent(taskMatch[1]);
        if (method === 'PUT' || method === 'PATCH') {
          const result = await service.updateTask(taskId, parseBody());
          return { statusCode: 200, headers, body: JSON.stringify(result) };
        }
        if (method === 'DELETE') {
          await service.deleteTask(taskId);
          return { statusCode: 204, headers };
        }
      }

      // Goals
      if (method === 'POST' && rawPath === '/goals') {
        const created = await service.createGoal(parseBody());
        return { statusCode: 201, headers, body: JSON.stringify(created) };
      }

      const goalProgressMatch = rawPath.match(/^\/goals\/([^/]+)\/progress$/);
      if (goalProgressMatch && method === 'POST') {
        const goalId = decodeURIComponent(goalProgressMatch[1]);
        const updated = await service.updateGoalProgress(goalId, parseBody());
        return { statusCode: 200, headers, body: JSON.stringify(updated) };
      }

      const goalMatch = rawPath.match(/^\/goals\/([^/]+)$/);
      if (goalMatch) {
        const goalId = decodeURIComponent(goalMatch[1]);
        if (method === 'PUT' || method === 'PATCH') {
          const updated = await service.updateGoal(goalId, parseBody());
          return { statusCode: 200, headers, body: JSON.stringify(updated) };
        }
        if (method === 'DELETE') {
          await service.deleteGoal(goalId);
          return { statusCode: 204, headers };
        }
      }

      // Contents (movies, series, etc.)
      if (method === 'POST' && rawPath === '/contents') {
        const created = await service.createContent(parseBody());
        return { statusCode: 201, headers, body: JSON.stringify(created) };
      }

      const contentMatch = rawPath.match(/^\/contents\/([^/]+)$/);
      if (contentMatch) {
        const contentId = decodeURIComponent(contentMatch[1]);
        if (method === 'PUT' || method === 'PATCH') {
          const updated = await service.updateContent(contentId, parseBody());
          return { statusCode: 200, headers, body: JSON.stringify(updated) };
        }
        if (method === 'DELETE') {
          await service.deleteContent(contentId);
          return { statusCode: 204, headers };
        }
      }

      // Events
      if (method === 'POST' && rawPath === '/events') {
        const created = await service.createEvent(parseBody());
        return { statusCode: 201, headers, body: JSON.stringify(created) };
      }

      const eventMatch = rawPath.match(/^\/events\/([^/]+)$/);
      if (eventMatch) {
        const eventId = decodeURIComponent(eventMatch[1]);
        if (method === 'PUT' || method === 'PATCH') {
          const updated = await service.updateEvent(eventId, parseBody());
          return { statusCode: 200, headers, body: JSON.stringify(updated) };
        }
        if (method === 'DELETE') {
          await service.deleteEvent(eventId);
          return { statusCode: 204, headers };
        }
      }

      // Tags
      if (method === 'POST' && rawPath === '/tags') {
        const body = parseBody<{ name: string; color: string }>();
        const created = await service.createTag(body.name, body.color);
        return { statusCode: 201, headers, body: JSON.stringify(created) };
      }

      const tagMatch = rawPath.match(/^\/tags\/([^/]+)$/);
      if (tagMatch) {
        const tagId = decodeURIComponent(tagMatch[1]);
        if (method === 'PUT' || method === 'PATCH') {
          const updated = await service.updateTag(tagId, parseBody());
          return { statusCode: 200, headers, body: JSON.stringify(updated) };
        }
        if (method === 'DELETE') {
          await service.deleteTag(tagId);
          return { statusCode: 204, headers };
        }
      }

      // Preferences
      if ((method === 'PUT' || method === 'PATCH') && rawPath === '/preferences') {
        const updated = await service.updatePreferences(parseBody());
        return { statusCode: 200, headers, body: JSON.stringify(updated) };
      }

      // Manual Test Weekly Report
      if (method === 'POST' && rawPath === '/reports/weekly/test') {
        const result = await service.sendTestWeeklyReport();
        return { statusCode: 200, headers, body: JSON.stringify(result) };
      }

      // Exports
      if (method === 'GET' && rawPath === '/export/json') {
        const json = await service.exportJson();
        return {
          statusCode: 200,
          headers: {
            ...headers,
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="organizacao-dados.json"',
          },
          body: json,
        };
      }

      if (method === 'GET' && rawPath === '/export/tasks.csv') {
        const csv = await service.exportTasksCsv();
        return {
          statusCode: 200,
          headers: {
            ...headers,
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="tarefas.csv"',
          },
          body: csv,
        };
      }

      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ error: 'Rota não encontrada.' }),
      };
    } catch (err: unknown) {
      if (err instanceof HttpError) {
        return {
          statusCode: err.statusCode,
          headers,
          body: JSON.stringify({ error: err.message, code: err.code }),
        };
      }
      console.error('Erro inesperado na API:', err);
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ error: 'Erro interno do servidor.' }),
      };
    }
  };
}

export const handler = createApiHandler();
