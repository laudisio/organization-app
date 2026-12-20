import { describe, expect, it } from 'vitest';
import { MemoryEmailSender } from '../services/emailSender.js';
import { OrganizationService } from '../services/organizationService.js';
import { ReminderService, computeReminderScheduledUtc } from '../services/reminderService.js';
import { WeeklyReportService } from '../services/weeklyReportService.js';
import { MemoryRepository } from '../storage/memoryRepository.js';

function createSetup() {
  const repo = new MemoryRepository();
  const email = new MemoryEmailSender();
  const reminders = new ReminderService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const reports = new WeeklyReportService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const service = new OrganizationService(repo, reminders, reports, 'rafalau2202@gmail.com');
  return { repo, email, reminders, service };
}

describe('Lembretes por e-mail (fuso, cancelamento, deduplicação e retentativas)', () => {
  it('calcula horário UTC respeitando America/Sao_Paulo (-03:00)', () => {
    // 2026-06-10 09:00 America/Sao_Paulo = 2026-06-10T12:00:00.000Z
    const atTime = computeReminderScheduledUtc(
      { id: 'r1', offsetType: 'at_time', enabled: true },
      '2026-06-10',
      '09:00',
      '09:00',
      'America/Sao_Paulo',
    );
    expect(atTime?.toISOString()).toBe('2026-06-10T12:00:00.000Z');

    const before15 = computeReminderScheduledUtc(
      { id: 'r2', offsetType: '15m_before', enabled: true },
      '2026-06-10',
      '09:00',
      '09:00',
      'America/Sao_Paulo',
    );
    expect(before15?.toISOString()).toBe('2026-06-10T11:45:00.000Z');

    const before1d = computeReminderScheduledUtc(
      { id: 'r3', offsetType: '1d_before', enabled: true },
      '2026-06-10',
      '09:00',
      '09:00',
      'America/Sao_Paulo',
    );
    expect(before1d?.toISOString()).toBe('2026-06-09T12:00:00.000Z');
  });

  it('envia lembrete no horário, inclui link e evita envio duplicado', async () => {
    const { email, reminders, service } = createSetup();
    const createdAt = new Date('2026-06-10T10:00:00Z');

    await service.createTask(
      {
        title: 'Reunião importante',
        dueDate: '2026-06-10',
        dueTime: '09:00', // 12:00Z em America/Sao_Paulo
        reminders: [{ id: 'r1', offsetType: '15m_before', enabled: true }], // 11:45Z
      },
      createdAt,
    );

    // Antes do horário (11:30Z): nada enviado
    const early = await reminders.dispatchDueReminders(
      'rafalau2202@gmail.com',
      new Date('2026-06-10T11:30:00Z'),
    );
    expect(early.sent).toBe(0);

    // No horário (11:46Z): envia 1 vez
    const first = await reminders.dispatchDueReminders(
      'rafalau2202@gmail.com',
      new Date('2026-06-10T11:46:00Z'),
    );
    expect(first.sent).toBe(1);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0].subject).toContain('Reunião importante');
    expect(email.sent[0].htmlBody).toContain('https://app.example.com/tarefas?item=');

    // Segunda execução logo em seguida: NÃO duplica
    const second = await reminders.dispatchDueReminders(
      'rafalau2202@gmail.com',
      new Date('2026-06-10T11:47:00Z'),
    );
    expect(second.sent).toBe(0);
    expect(email.sent).toHaveLength(1);
  });

  it('cancela lembretes futuros quando a tarefa é concluída', async () => {
    const { email, reminders, service } = createSetup();
    const task = await service.createTask(
      {
        title: 'Pagar boleto',
        dueDate: '2026-06-10',
        dueTime: '14:00',
        reminders: [{ id: 'r1', offsetType: '1h_before', enabled: true }],
      },
      new Date('2026-06-10T10:00:00Z'),
    );

    // Concluir antes do lembrete
    await service.updateTask(
      task.id,
      { status: 'concluida' },
      new Date('2026-06-10T11:00:00Z'),
    );

    const res = await reminders.dispatchDueReminders(
      'rafalau2202@gmail.com',
      new Date('2026-06-10T17:00:00Z'),
    );
    expect(res.sent).toBe(0);
    expect(email.sent).toHaveLength(0);
  });

  it('implementa retentativas controladas e registra tentativas e falhas', async () => {
    const { repo, email, reminders, service } = createSetup();
    await service.createTask(
      {
        title: 'Enviar documento',
        dueDate: '2026-06-10',
        dueTime: '09:00',
        reminders: [{ id: 'r1', offsetType: 'at_time', enabled: true }], // 12:00Z
      },
      new Date('2026-06-10T10:00:00Z'),
    );

    email.failNextCount = 1;

    // 1ª tentativa falha -> agenda retry para +5 min
    const attempt1 = await reminders.dispatchDueReminders(
      'rafalau2202@gmail.com',
      new Date('2026-06-10T12:01:00Z'),
    );
    expect(attempt1.retried).toBe(1);
    expect(email.sent).toHaveLength(0);

    // 2ª tentativa após 6 min -> sucesso
    const attempt2 = await reminders.dispatchDueReminders(
      'rafalau2202@gmail.com',
      new Date('2026-06-10T12:07:00Z'),
    );
    expect(attempt2.sent).toBe(1);
    expect(email.sent).toHaveLength(1);

    const jobs = await repo.listReminderJobs();
    expect(jobs[0].attempts).toBe(2);
    expect(jobs[0].logs).toHaveLength(2);
    expect(jobs[0].logs[0].success).toBe(false);
    expect(jobs[0].logs[1].success).toBe(true);
  });
});
