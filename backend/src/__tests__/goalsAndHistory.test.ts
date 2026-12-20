import { computeGoalMetrics } from '@organization-app/shared';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../auth.js';
import { MemoryEmailSender } from '../services/emailSender.js';
import { OrganizationService } from '../services/organizationService.js';
import { ReminderService } from '../services/reminderService.js';
import { WeeklyReportService } from '../services/weeklyReportService.js';
import { MemoryRepository } from '../storage/memoryRepository.js';

function createSetup() {
  const repo = new MemoryRepository();
  const email = new MemoryEmailSender();
  const reminders = new ReminderService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const reports = new WeeklyReportService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const service = new OrganizationService(repo, reminders, reports, 'rafalau2202@gmail.com');
  return { repo, service };
}

describe('Metas, histórico, concorrência otimista e exportações', () => {
  it('registra histórico de progresso, calcula ritmo linear e conclui automaticamente em 100%', async () => {
    const { service } = createSetup();
    const goal = await service.createGoal(
      {
        title: 'Certificação AWS',
        startDate: '2026-05-01',
        deadline: '2026-05-31',
        progress: 0,
      },
      new Date('2026-05-01T12:00:00Z'),
    );

    const at40 = await service.updateGoalProgress(
      goal.id,
      { progress: 40, note: 'Concluí módulo IAM e Lambda' },
      new Date('2026-05-16T12:00:00Z'),
    );
    expect(at40.progress).toBe(40);
    expect(at40.status).toBe('em_andamento');
    expect(at40.progressHistory).toHaveLength(1);
    expect(at40.progressHistory[0].previousProgress).toBe(0);
    expect(at40.progressHistory[0].newProgress).toBe(40);

    const metrics = computeGoalMetrics(at40, 'America/Sao_Paulo', new Date('2026-05-16T12:00:00Z'));
    expect(metrics.remainingDays).toBe(15);
    expect(metrics.expectedLinearProgress).toBe(50);
    expect(metrics.paceDisclaimer).toContain('Referência linear');

    const at100 = await service.updateGoalProgress(
      goal.id,
      { progress: 100, note: 'Aprovado!' },
      new Date('2026-06-05T12:00:00Z'),
    );
    expect(at100.status).toBe('concluida');
    expect(at100.completedAt).toBeTruthy();

    // Meta concluída não gera alerta de atraso mesmo após o prazo
    const completedMetrics = computeGoalMetrics(
      at100,
      'America/Sao_Paulo',
      new Date('2026-06-05T12:00:00Z'),
    );
    expect(completedMetrics.isOverdue).toBe(false);
    expect(completedMetrics.overdueDays).toBe(0);
  });

  it('evita perda silenciosa de dados com controle de versão otimista (409 Conflict)', async () => {
    const { service } = createSetup();
    const task = await service.createTask({ title: 'Tarefa original' });

    // Dispositivo A salva com sucesso (version 1 -> 2)
    await service.updateTask(task.id, { title: 'Editada no celular', version: 1 });

    // Dispositivo B tenta salvar com versão antiga (version 1) -> 409
    await expect(
      service.updateTask(task.id, { title: 'Editada no PC', version: 1 }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'VERSION_CONFLICT' } satisfies Partial<HttpError>);
  });

  it('exporta JSON completo e CSV de tarefas', async () => {
    const { service } = createSetup();
    await service.createTask({ title: 'Comprar café', priority: 'alta' });
    const json = await service.exportJson();
    const parsed = JSON.parse(json);
    expect(parsed.tasks).toHaveLength(1);

    const csv = await service.exportTasksCsv();
    expect(csv).toContain('Comprar café');
    expect(csv).toContain('Título');
  });
});
