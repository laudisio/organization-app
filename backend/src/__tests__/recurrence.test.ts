import { generateOccurrenceDates, resolveTaskDisplayItems } from '@organization-app/shared';
import { describe, expect, it } from 'vitest';
import { MemoryEmailSender } from '../services/emailSender.js';
import { OrganizationService } from '../services/organizationService.js';
import { ReminderService } from '../services/reminderService.js';
import { WeeklyReportService } from '../services/weeklyReportService.js';
import { MemoryRepository } from '../storage/memoryRepository.js';

function createService() {
  const repo = new MemoryRepository();
  const email = new MemoryEmailSender();
  const reminders = new ReminderService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const reports = new WeeklyReportService(repo, email, 'https://app.example.com', 'rafalau2202@gmail.com');
  const service = new OrganizationService(repo, reminders, reports, 'rafalau2202@gmail.com');
  return { repo, service };
}

describe('Motor de recorrência e ocorrências independentes', () => {
  it('gera recorrência diária dentro de data inicial e final', () => {
    const dates = generateOccurrenceDates(
      { frequency: 'daily', startDate: '2026-05-01', endDate: '2026-05-04' },
      '2026-05-01',
      '2026-05-10',
    );
    expect(dates).toEqual(['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04']);
  });

  it('gera recorrência semanal apenas nos dias da semana escolhidos', () => {
    // 2026-05-04 is Monday (1), 2026-05-06 is Wednesday (3), 2026-05-08 is Friday (5)
    const dates = generateOccurrenceDates(
      { frequency: 'weekly', daysOfWeek: [1, 3, 5], startDate: '2026-05-04' },
      '2026-05-04',
      '2026-05-10',
    );
    expect(dates).toEqual(['2026-05-04', '2026-05-06', '2026-05-08']);
  });

  it('trata recorrência mensal dia 31 com último dia válido vs pular mês', () => {
    const lastValid = generateOccurrenceDates(
      {
        frequency: 'monthly',
        dayOfMonth: 31,
        monthlyOverflow: 'last_valid_day',
        startDate: '2026-01-31',
      },
      '2026-01-01',
      '2026-05-31',
    );
    expect(lastValid).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);

    const skip = generateOccurrenceDates(
      {
        frequency: 'monthly',
        dayOfMonth: 31,
        monthlyOverflow: 'skip_month',
        startDate: '2026-01-31',
      },
      '2026-01-01',
      '2026-05-31',
    );
    expect(skip).toEqual(['2026-01-31', '2026-03-31', '2026-05-31']);
  });

  it('concluir ocorrência de hoje não conclui futuras e mantém vencidas visíveis até concluir ou ignorar', async () => {
    const { repo, service } = createService();
    const task = await service.createTask(
      {
        title: 'Estudar inglês',
        recurrence: { frequency: 'daily', startDate: '2026-05-01' },
      },
      new Date('2026-05-01T12:00:00Z'),
    );

    // Concluir apenas 2026-05-03 (hoje), deixando 01 e 02 sem concluir
    await service.upsertOccurrence(
      task.id,
      '2026-05-03',
      { status: 'concluida' },
      new Date('2026-05-03T12:00:00Z'),
    );

    const occs = await repo.listOccurrences();
    const resolved = resolveTaskDisplayItems([task], occs, '2026-05-03', '2026-05-05', '2026-05-03');

    const byDate = new Map(resolved.map((i) => [i.occurrenceDate, i.status]));
    // 01 e 02 vencidas continuam visíveis como pendentes (atrasadas)
    expect(byDate.get('2026-05-01')).toBe('pendente');
    expect(byDate.get('2026-05-02')).toBe('pendente');
    // 03 concluída
    expect(byDate.get('2026-05-03')).toBe('concluida');
    // 04 e 05 futuras continuam pendentes
    expect(byDate.get('2026-05-04')).toBe('pendente');
    expect(byDate.get('2026-05-05')).toBe('pendente');

    // Ignorar explicitamente 2026-05-01 remove da lista de atrasadas fora da janela
    await service.upsertOccurrence(
      task.id,
      '2026-05-01',
      { status: 'ignorada' },
      new Date('2026-05-03T13:00:00Z'),
    );
    const occsAfter = await repo.listOccurrences();
    const resolvedAfter = resolveTaskDisplayItems([task], occsAfter, '2026-05-03', '2026-05-05', '2026-05-03');
    expect(resolvedAfter.some((i) => i.occurrenceDate === '2026-05-01')).toBe(false);
    expect(resolvedAfter.some((i) => i.occurrenceDate === '2026-05-02')).toBe(true);
  });

  it('alterar apenas esta ocorrência vs esta e as próximas preserva histórico concluído', async () => {
    const { repo, service } = createService();
    const task = await service.createTask(
      {
        title: 'Academia',
        dueTime: '07:00',
        recurrence: { frequency: 'daily', startDate: '2026-05-01' },
      },
      new Date('2026-05-01T10:00:00Z'),
    );

    // Concluir dia 01
    await service.upsertOccurrence(task.id, '2026-05-01', { status: 'concluida' });

    // Alterar apenas dia 02
    await service.updateTask(task.id, {
      scope: 'this_occurrence',
      occurrenceDate: '2026-05-02',
      title: 'Academia (treino especial)',
      dueTime: '18:00',
    });

    // Alterar dia 03 e próximas
    await service.updateTask(task.id, {
      scope: 'this_and_future',
      occurrenceDate: '2026-05-03',
      title: 'Academia + Corrida',
      dueTime: '06:30',
    });

    const updatedTask = (await repo.getTask(task.id))!;
    const occs = await repo.listOccurrences();
    const items = resolveTaskDisplayItems([updatedTask], occs, '2026-05-01', '2026-05-04', '2026-05-03');

    const map = new Map(items.map((i) => [i.occurrenceDate, i]));
    // Dia 01 preservou título original e conclusão
    expect(map.get('2026-05-01')?.title).toBe('Academia');
    expect(map.get('2026-05-01')?.status).toBe('concluida');
    // Dia 02 tem override exclusivo
    expect(map.get('2026-05-02')?.title).toBe('Academia (treino especial)');
    expect(map.get('2026-05-02')?.dueTime).toBe('18:00');
    // Dia 03 e 04 herdaram a alteração futura
    expect(map.get('2026-05-03')?.title).toBe('Academia + Corrida');
    expect(map.get('2026-05-04')?.title).toBe('Academia + Corrida');
  });
});
