import { loadConfig } from '../config.js';
import { SesEmailSender } from '../services/emailSender.js';
import { WeeklyReportService } from '../services/weeklyReportService.js';
import { DynamoRepository } from '../storage/repository.js';

export async function handler() {
  const cfg = loadConfig();
  const repo = new DynamoRepository(cfg.tableName, cfg.awsRegion);
  const emailSender = new SesEmailSender(cfg.awsRegion);
  const service = new WeeklyReportService(repo, emailSender, cfg.appBaseUrl, cfg.sesFromEmail);

  const result = await service.runScheduledCheck(new Date());
  console.log('WeeklyReport verificação concluída:', JSON.stringify(result));
  return result;
}
