import cron from 'node-cron';
import { prisma } from '@/lib/prisma';
import { enqueueCaseCheck } from './queue';
import { ECOURTS } from '@/config/ecourts';
import { CheckFrequency } from '@/config/constants';
import { createLogger } from '@/lib/logger';

const logger = createLogger('batch-scheduler');

function shouldCheck(lastCheckedAt: Date | null, frequency: string): boolean {
  if (!lastCheckedAt) return true;

  const now = Date.now();
  const elapsed = now - lastCheckedAt.getTime();

  switch (frequency) {
    case CheckFrequency.TWICE_DAILY:
      return elapsed > 10 * 60 * 60 * 1000; // 10 hours
    case CheckFrequency.WEEKLY:
      return elapsed > 6 * 24 * 60 * 60 * 1000; // 6 days
    case CheckFrequency.DAILY:
    default:
      return elapsed > 20 * 60 * 60 * 1000; // 20 hours
  }
}

async function scheduleBatch(): Promise<void> {
  logger.info('Starting batch case check scheduling');

  const cases = await prisma.trackedCase.findMany({
    where: { isActive: true },
    select: {
      id: true,
      lastCheckedAt: true,
      checkFrequency: true,
    },
  });

  const casesToCheck = cases.filter((c) => shouldCheck(c.lastCheckedAt, c.checkFrequency));

  logger.info(
    { total: cases.length, toCheck: casesToCheck.length },
    'Cases scheduled for checking'
  );

  // Spread jobs over the window with minDelayMs between each
  for (let i = 0; i < casesToCheck.length; i++) {
    const delayMs = i * ECOURTS.RATE_LIMIT.minDelayMs;
    await enqueueCaseCheck(casesToCheck[i].id, delayMs);
  }
}

export function startBatchScheduler(): cron.ScheduledTask {
  // Run every 6 hours
  return cron.schedule('0 */6 * * *', async () => {
    try {
      await scheduleBatch();
    } catch (err) {
      logger.error({ err }, 'Batch scheduler error');
    }
  });
}
