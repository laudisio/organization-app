import { describe, expect, it } from 'vitest';
import { MemoryEmailSender } from '../services/emailSender.js';
import { OrganizationService } from '../services/organizationService.js';
import { ReminderService } from '../services/reminderService.js';
import { WeeklyReportService, shouldSendWeeklyReportNow } from '../services/weeklyReportService.js';
import { MemoryRepository } from '../storage/memoryRepository.js';

function createSetup() {
  const repo = new MemoryRepository();
  const email = new MemoryEmailSender();
  const reminders = new ReminderService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const reports = new WeeklyReportService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const service = new OrganizationService(repo, reminders, reports, 'rafalau2202@gmail.com');
  return { repo, email, reports, service };
}

describe('Relatório semanal automático', () => {
  it('dispara sexta-feira às 08h America/Sao_Paulo e não duplica na mesma semana', async () => {
    const { email, reports, service } = createSetup();
    const prefs = await service.ensurePreferences('2026-05-01T00:00:00Z');

    // 2026-05-08 é sexta-feira. 07:55 Brasília = 10:55Z -> ainda não
    const before = shouldSendWeeklyReportNow(prefs, new Date('2026-05-08T10:55:00Z'));
    expect(before.shouldSend).toBe(false);

    // 08:00 Brasília = 11:00Z -> deve enviar
    const atTime = shouldSendWeeklyReportNow(prefs, new Date('2026-05-08T11:00:00Z'));
    expect(atTime.shouldSend).toBe(true);

    const run1 = await reports.runScheduledCheck(new Date('2026-05-08T11:00:00Z'));
    expect(run1.sent).toBe(true);
    expect(email.sent).toHaveLength(1);

    // 08:15 Brasília do mesmo dia -> não deve duplicar
    const run2 = await reports.runScheduledCheck(new Date('2026-05-08T11:15:00Z'));
    expect(run2.sent).toBe(false);
    expect(email.sent).toHaveLength(1);
  });

  it('gera relatório com evolução de metas, resumo recorrente, HTML e texto simples, e envio de teste', async () => {
    const { email, reports, service } = createSetup();
    const now = new Date('2026-05-08T11:00:00Z');

    const goal = await service.createGoal(
      {
        title: 'Ler 12 livros',
        startDate: '2026-01-01',
        deadline: '2026-12-31',
        progress: 25,
      },
      new Date('2026-05-01T10:00:00Z'),
    );

    await service.createTask(
      {
        title: 'Meditar',
        recurrence: { frequency: 'daily', startDate: '2026-05-01' },
      },
      new Date('2026-05-01T10:00:00Z'),
    );

    await service.createEvent(
      {
        title: 'Viagem',
        startDate: '2026-05-10',
        endDate: '2026-05-15',
        allDay: true,
      },
      new Date('2026-05-02T10:00:00Z'),
    );

    // Simular snapshot anterior de 25% e evoluir meta para 40%
    await service.updatePreferences({
      weeklyReport: {
        enabled: true,
        dayOfWeek: 5,
        time: '08:00',
        lastSentAt: '2026-05-01T11:00:00Z',
        lastSentWeekKey: '2026-W18',
        lastGoalProgressSnapshot: { [goal.id]: 25 },
      },
    });
    await service.updateGoalProgress(goal.id, { progress: 40, note: 'Terminei o livro 5' }, now);

    // Enviar relatório de teste
    await service.sendTestWeeklyReport(now);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0].subject).toContain('[TESTE]');
    expect(email.sent[0].htmlBody).toContain('Ler 12 livros');
    expect(email.sent[0].htmlBody).toContain('+15%');
    expect(email.sent[0].htmlBody).toContain('Meditar');
    expect(email.sent[0].htmlBody).toContain('Viagem');
    expect(email.sent[0].textBody).toContain('Abrir aplicativo: https://app.example.com');

    // Envio de teste não deve impedir envio oficial agendado da semana
    const scheduled = await reports.runScheduledCheck(now);
    expect(scheduled.sent).toBe(true);
    expect(email.sent).toHaveLength(2);
  });
});
