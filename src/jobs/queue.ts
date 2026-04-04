import { createHash } from 'crypto';
import { getBoss } from '@/lib/pgboss';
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

export interface TranscriptSyncJobData {
  cnrNumber: string;
}

/**
 * pg-boss requires job IDs to be valid UUIDs. This derives a deterministic
 * UUID v4-shaped string from an arbitrary key so the same logical job always
 * maps to the same ID (enabling deduplication via ON CONFLICT DO NOTHING).
 */
function deterministicUuid(key: string): string {
  const hash = createHash('sha256').update(key).digest('hex');
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    '4' + hash.slice(13, 16),        // version 4
    ((parseInt(hash[16], 16) & 0x3) | 0x8).toString(16) + hash.slice(17, 20), // variant
    hash.slice(20, 32),
  ].join('-');
}

export async function enqueueCaseCheck(
  trackedCaseId: string,
  delayMs = 0,
  deduplicate = true
): Promise<void> {
  const boss = await getBoss();
  await boss.createQueue(QueueName.CASE_CHECK);
  await boss.send(QueueName.CASE_CHECK, { trackedCaseId }, {
    ...(deduplicate ? { id: deterministicUuid(`casecheck-${trackedCaseId}`) } : {}),
    ...(delayMs > 0 ? { startAfter: Math.ceil(delayMs / 1000) } : {}),
    retryLimit: 2,
    retryDelay: 30,
    retryBackoff: true,
  });
}

export async function enqueueNotification(data: NotificationJobData): Promise<void> {
  const boss = await getBoss();
  await boss.createQueue(QueueName.NOTIFICATION);
  await boss.send(QueueName.NOTIFICATION, data, {
    retryLimit: 4,
    retryDelay: 5,
    retryBackoff: true,
  });
}

export async function enqueueTranscriptSync(cnrNumber: string): Promise<void> {
  const boss = await getBoss();
  await boss.createQueue(QueueName.TRANSCRIPT_SYNC);
  await boss.send(QueueName.TRANSCRIPT_SYNC, { cnrNumber }, {
    id: deterministicUuid(`transcript-sync-${cnrNumber}`),
    retryLimit: 1,
    retryDelay: 60,
    retryBackoff: true,
  });
}
