import { loadConfig } from '../config.js';
import { SesEmailSender } from '../services/emailSender.js';
import { ReminderService } from '../services/reminderService.js';
import { DynamoRepository } from '../storage/repository.js';

export async function handler() {
  const cfg = loadConfig();
  const repo = new DynamoRepository(cfg.tableName, cfg.awsRegion);
  const emailSender = new SesEmailSender(cfg.awsRegion);
  const service = new ReminderService(repo, emailSender, cfg.appBaseUrl, cfg.sesFromEmail);

  const prefs = await repo.getPreferences();
  const recipient = prefs?.recipientEmail || cfg.allowedEmail;

  const stats = await service.dispatchDueReminders(recipient, new Date());
  console.log('ReminderDispatcher concluído:', JSON.stringify(stats));
  return stats;
}
