import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '@/lib/redis';
import { QueueName } from '@/config/constants';
import { fetchCaseStatusByCNR } from '@/scraper/ecourts-client';
import { generateTranscript } from '@/lib/transcript';
import { createLogger } from '@/lib/logger';
import type { TranscriptSyncJobData } from './queue';

const logger = createLogger('transcript-sync-job');

async function processJob(job: Job<TranscriptSyncJobData>): Promise<void> {
  const { cnrNumber } = job.data;
  logger.info({ cnrNumber, jobId: job.id }, 'Starting transcript sync');

  // Scrape case from eCourts — this also downloads all order PDFs as a side effect
  const caseData = await fetchCaseStatusByCNR(cnrNumber);

  if (!caseData) {
    logger.warn({ cnrNumber }, 'No data returned from eCourts — CNR may not exist');
    return;
  }

  logger.info(
    { cnrNumber, orders: caseData.orders.length },
    'Scrape complete, generating transcript'
  );

  await generateTranscript(cnrNumber);

  logger.info({ cnrNumber }, 'Transcript sync complete');
}

export function createTranscriptSyncWorker(): Worker {
  return new Worker(QueueName.TRANSCRIPT_SYNC, processJob, {
    connection: createRedisConnection(),
    concurrency: 1, // scraping must stay single-threaded
  });
}
