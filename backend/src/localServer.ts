import http from 'node:http';
import path from 'node:path';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { loadConfig } from './config.js';
import { createApiHandler } from './handlers/api.js';
import { MemoryEmailSender } from './services/emailSender.js';
import { OrganizationService } from './services/organizationService.js';
import { ReminderService } from './services/reminderService.js';
import { WeeklyReportService } from './services/weeklyReportService.js';
import { MemoryRepository } from './storage/memoryRepository.js';

const PORT = Number(process.env.PORT || 4000);
const cfg = loadConfig();
const dataFile = path.resolve(process.cwd(), '.local-data.json');
const repo = new MemoryRepository(dataFile);
const emailSender = new MemoryEmailSender();
const reminderService = new ReminderService(repo, emailSender, cfg.appBaseUrl, cfg.sesFromEmail);
const weeklyReportService = new WeeklyReportService(
  repo,
  emailSender,
  cfg.appBaseUrl,
  cfg.sesFromEmail,
);
const orgService = new OrganizationService(
  repo,
  reminderService,
  weeklyReportService,
  cfg.allowedEmail,
);

const apiHandler = createApiHandler({
  repo,
  service: orgService,
  allowedEmail: cfg.allowedEmail,
  allowLocalDevToken: true,
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const body = chunks.length > 0 ? Buffer.concat(chunks).toString('utf-8') : undefined;

  const event = {
    version: '2.0',
    routeKey: `${req.method} ${url.pathname}`,
    rawPath: url.pathname,
    rawQueryString: url.search.replace(/^\?/, ''),
    headers: Object.fromEntries(
      Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v || '']),
    ),
    requestContext: {
      http: {
        method: req.method || 'GET',
        path: url.pathname,
      },
    },
    body,
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEventV2;

  const result = (await apiHandler(event)) as APIGatewayProxyStructuredResultV2;
  res.writeHead(result.statusCode || 200, (result.headers as Record<string, string>) || {});
  res.end(result.body || '');
});

server.listen(PORT, () => {
  console.log(`[API Local] Rodando em http://localhost:${PORT} (usuário autorizado: ${cfg.allowedEmail})`);
  console.log(`[API Local] Persistência local em: ${dataFile}`);
  console.log('[API Local] Nota: E-mails em modo local são capturados em memória (sem envio real SES).');
});
