/**
 * Worker process entry point.
 * Run with: npm run worker:dev (development) or npm run worker:start (production)
 *
 * This process holds:
 * - The single Playwright browser instance (no browser in Next.js process)
 * - pg-boss workers for case checking and notifications
 * - Cron jobs for batch scheduling and hearing reminders
 *
 * NEVER import this file from Next.js pages or API routes.
 */

import 'dotenv/config';
import { BrowserManager } from '@/scraper/browser-manager';
import { initTesseract, terminateTesseract } from '@/scraper/captcha-solver';
import { registerCaseCheckWorker } from '@/jobs/case-check.job';
import { registerNotificationWorker } from '@/jobs/notification.job';
import { registerTranscriptSyncWorker } from '@/jobs/transcript-sync.job';
import { startBatchScheduler } from '@/jobs/batch-scheduler';
import { startHearingReminderScheduler } from '@/notifications/scheduler';
import { getBoss } from '@/lib/pgboss';
import { createLogger } from '@/lib/logger';

const logger = createLogger('worker');

async function main() {
  logger.info('Starting eCourts worker process...');

  await BrowserManager.getInstance().initialize();
  await initTesseract();

  const boss = await getBoss();
  boss.on('error', (err: unknown) => logger.error({ err }, 'pg-boss error'));

  await registerCaseCheckWorker(boss);
  await registerNotificationWorker(boss);
  await registerTranscriptSyncWorker(boss);

  const batchScheduler = startBatchScheduler();
  const reminderScheduler = startHearingReminderScheduler();

  logger.info('Worker process ready. Waiting for jobs...');

  async function shutdown(signal: string) {
    logger.info({ signal }, 'Shutting down worker...');

    batchScheduler.stop();
    reminderScheduler.stop();

    await boss.stop();

    await terminateTesseract();
    await BrowserManager.getInstance().close();

    logger.info('Worker shutdown complete');
    process.exit(0);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'Worker process crashed');
  process.exit(1);
});
