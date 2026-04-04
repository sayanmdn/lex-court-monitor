import { PgBoss, type Job } from 'pg-boss';
import { QueueName } from '@/config/constants';
import { fetchCaseStatusByCNR } from '@/scraper/ecourts-client';
import { generateTranscript } from '@/lib/transcript';
import { createLogger } from '@/lib/logger';
import type { TranscriptSyncJobData } from './queue';

const logger = createLogger('transcript-sync-job');

async function processJob(jobs: Job<TranscriptSyncJobData>[]): Promise<void> {
  const job = jobs[0];
  const { cnrNumber } = job.data;
  logger.info({ cnrNumber, jobId: job.id }, 'Starting transcript sync');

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

  logger.info({ cnrNumber, jobId: job.id }, 'Transcript sync complete');
}

export async function registerTranscriptSyncWorker(boss: PgBoss): Promise<void> {
  await boss.createQueue(QueueName.TRANSCRIPT_SYNC);
  await boss.work<TranscriptSyncJobData>(QueueName.TRANSCRIPT_SYNC, { localConcurrency: 1, batchSize: 1 }, processJob);
}
