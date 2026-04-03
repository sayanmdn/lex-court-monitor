/**
 * Worker process entry point.
 * Run with: npm run worker:dev (development) or npm run worker:start (production)
 *
 * This process holds:
 * - The single Playwright browser instance (no browser in Next.js process)
 * - BullMQ workers for case checking and notifications
 * - Cron jobs for batch scheduling and hearing reminders
 *
 * NEVER import this file from Next.js pages or API routes.
 */

import 'dotenv/config';
import { BrowserManager } from '@/scraper/browser-manager';
import { initTesseract, terminateTesseract } from '@/scraper/captcha-solver';
import { createCaseCheckWorker } from '@/jobs/case-check.job';
import { createNotificationWorker } from '@/jobs/notification.job';
import { createTranscriptSyncWorker } from '@/jobs/transcript-sync.job';
import { startBatchScheduler } from '@/jobs/batch-scheduler';
import { startHearingReminderScheduler } from '@/notifications/scheduler';
import { createLogger } from '@/lib/logger';

const logger = createLogger('worker');

async function main() {
  logger.info('Starting eCourts worker process...');

  // Initialize browser
  await BrowserManager.getInstance().initialize();

  // Initialize Tesseract OCR
  await initTesseract();

  // Create BullMQ workers
  const caseCheckWorker = createCaseCheckWorker();
  const notificationWorker = createNotificationWorker();
  const transcriptSyncWorker = createTranscriptSyncWorker();

  caseCheckWorker.on('completed', (job) => {
    logger.info({ jobId: job.id }, 'Case check completed');
  });

  caseCheckWorker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Case check failed');
  });

  notificationWorker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Notification failed');
  });

  transcriptSyncWorker.on('completed', (job) => {
    logger.info({ jobId: job.id }, 'Transcript sync completed');
  });

  transcriptSyncWorker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Transcript sync failed');
  });

  // Start cron schedulers
  const batchScheduler = startBatchScheduler();
  const reminderScheduler = startHearingReminderScheduler();

  logger.info('Worker process ready. Waiting for jobs...');

  // Graceful shutdown
  async function shutdown(signal: string) {
    logger.info({ signal }, 'Shutting down worker...');

    batchScheduler.stop();
    reminderScheduler.stop();

    await Promise.allSettled([
      caseCheckWorker.close(),
      notificationWorker.close(),
      transcriptSyncWorker.close(),
    ]);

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
