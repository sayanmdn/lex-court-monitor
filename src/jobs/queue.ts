import { Queue } from 'bullmq';
import { createRedisConnection } from '@/lib/redis';
import { QueueName } from '@/config/constants';

export interface CaseCheckJobData {
  trackedCaseId: string;
}

export interface NotificationJobData {
  notificationId: string;
  userId: string;
  caseId: string | null;
  channel: string;
  type: string;
  content: string;
}

export interface CourtMetadataJobData {
  stateCode?: string; // if omitted, refresh all
}

export interface TranscriptSyncJobData {
  cnrNumber: string;
}

// Each Queue gets its own Redis connection (BullMQ requirement)
export const caseCheckQueue = new Queue<CaseCheckJobData>(QueueName.CASE_CHECK, {
  connection: createRedisConnection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 200 },
  },
});

export const notificationQueue = new Queue<NotificationJobData>(QueueName.NOTIFICATION, {
  connection: createRedisConnection(),
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { count: 500 },
    removeOnFail: { count: 200 },
  },
});

export const courtMetadataQueue = new Queue<CourtMetadataJobData>(QueueName.COURT_METADATA, {
  connection: createRedisConnection(),
  defaultJobOptions: {
    attempts: 2,
    removeOnComplete: true,
    removeOnFail: { count: 50 },
  },
});

export const transcriptSyncQueue = new Queue<TranscriptSyncJobData>(QueueName.TRANSCRIPT_SYNC, {
  connection: createRedisConnection(),
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: { count: 50 },
    removeOnFail: { count: 50 },
  },
});

/**
 * Enqueue an on-demand transcript sync for a CNR that isn't yet in the system.
 * Deduplicates by CNR so rapid repeated requests don't stack up.
 */
export async function enqueueTranscriptSync(cnrNumber: string): Promise<void> {
  await transcriptSyncQueue.add(
    'sync',
    { cnrNumber },
    { jobId: `transcript-sync-${cnrNumber}` }
  );
}

/**
 * Enqueue an immediate case check, deduplicating by case ID.
 */
/**
 * Enqueue a case check.
 * @param deduplicate - When true (default), uses a stable jobId so duplicate
 *   scheduled checks are ignored by BullMQ. Pass false for manual/on-demand
 *   refreshes that should always run regardless of existing jobs.
 */
export async function enqueueCaseCheck(
  trackedCaseId: string,
  delayMs = 0,
  deduplicate = true
): Promise<void> {
  await caseCheckQueue.add(
    'check',
    { trackedCaseId },
    {
      ...(deduplicate ? { jobId: `casecheck-${trackedCaseId}` } : {}),
      delay: delayMs,
    }
  );
}
