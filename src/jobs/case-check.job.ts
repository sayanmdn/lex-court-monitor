import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '@/lib/redis';
import { prisma } from '@/lib/prisma';
import { QueueName, ChangeType } from '@/config/constants';
import { fetchCaseStatusByCNR } from '@/scraper/ecourts-client';
import { CaseData } from '@/scraper/types';
import { notificationQueue } from './queue';
import { buildStatusChangeNotifications } from '@/notifications/scheduler';
import { createLogger } from '@/lib/logger';
import type { TrackedCase } from '@prisma/client';

const logger = createLogger('case-check-job');

interface StatusChangeRecord {
  changeType: string;
  oldValue: string | null;
  newValue: string | null;
}

export function detectChanges(stored: TrackedCase, fresh: CaseData): StatusChangeRecord[] {
  const changes: StatusChangeRecord[] = [];

  const storedNextDate = stored.nextHearingDate?.toISOString().split('T')[0] ?? null;
  const freshNextDate = fresh.nextHearingDate?.toISOString().split('T')[0] ?? null;

  if (storedNextDate !== freshNextDate) {
    changes.push({
      changeType: ChangeType.HEARING_DATE_CHANGED,
      oldValue: storedNextDate,
      newValue: freshNextDate,
    });
  }

  if (stored.currentStage !== fresh.currentStage) {
    changes.push({
      changeType: ChangeType.STAGE_CHANGED,
      oldValue: stored.currentStage,
      newValue: fresh.currentStage,
    });
  }

  if (stored.judgeName !== fresh.judgeName && fresh.judgeName) {
    changes.push({
      changeType: ChangeType.JUDGE_CHANGED,
      oldValue: stored.judgeName,
      newValue: fresh.judgeName,
    });
  }

  if (!stored.decisionDate && fresh.decisionDate) {
    changes.push({
      changeType: ChangeType.CASE_DISPOSED,
      oldValue: null,
      newValue: fresh.decisionDate.toISOString(),
    });
  }

  return changes;
}

async function persistCaseData(trackedCaseId: string, data: CaseData): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Update main case record
    await tx.trackedCase.update({
      where: { id: trackedCaseId },
      data: {
        caseTitle: data.caseTitle ?? undefined,
        currentStage: data.currentStage ?? undefined,
        nextHearingDate: data.nextHearingDate ?? undefined,
        lastHearingDate: data.lastHearingDate ?? undefined,
        judgeName: data.judgeName ?? undefined,
        courtNumber: data.courtNumber ?? undefined,
        decisionDate: data.decisionDate ?? undefined,
        caseDisposition: data.caseDisposition ?? undefined,
        lastCheckedAt: new Date(),
      },
    });

    // Upsert parties
    for (const party of data.parties) {
      await tx.party.upsert({
        where: {
          // No unique constraint on parties — use a compound check
          id: `${trackedCaseId}-${party.role}-${party.partyIndex}`,
        },
        update: {
          name: party.name,
          advocateName: party.advocateName,
        },
        create: {
          id: `${trackedCaseId}-${party.role}-${party.partyIndex}`,
          caseId: trackedCaseId,
          name: party.name,
          role: party.role,
          advocateName: party.advocateName,
          partyIndex: party.partyIndex,
        },
      });
    }

    // Upsert hearings (deduplication via @@unique)
    for (const hearing of data.hearings) {
      await tx.hearing.upsert({
        where: {
          caseId_hearingDate_purpose: {
            caseId: trackedCaseId,
            hearingDate: hearing.hearingDate,
            purpose: hearing.purpose,
          },
        },
        update: {
          judgeName: hearing.judgeName,
          businessDate: hearing.businessDate,
        },
        create: {
          caseId: trackedCaseId,
          judgeName: hearing.judgeName,
          businessDate: hearing.businessDate,
          hearingDate: hearing.hearingDate,
          purpose: hearing.purpose,
        },
      });
    }

    // Upsert orders — never overwrite an existing pdfUrl with null (download may
    // have failed transiently; keep the previously saved URL).
    for (const order of data.orders) {
      await tx.order.upsert({
        where: { caseId_orderDate: { caseId: trackedCaseId, orderDate: order.orderDate } },
        update: {
          orderDetails: order.orderDetails,
          ...(order.pdfUrl != null && { pdfUrl: order.pdfUrl }),
        },
        create: {
          caseId: trackedCaseId,
          orderDate: order.orderDate,
          orderDetails: order.orderDetails,
          pdfUrl: order.pdfUrl,
        },
      });
    }

    // Upsert IAs
    for (const ia of data.ias) {
      const existing = await tx.interlocutoryApplication.findFirst({
        where: { caseId: trackedCaseId, iaNumber: ia.iaNumber },
      });
      if (!existing) {
        await tx.interlocutoryApplication.create({
          data: {
            caseId: trackedCaseId,
            iaNumber: ia.iaNumber,
            iaStatus: ia.iaStatus,
            filingDate: ia.filingDate,
          },
        });
      } else {
        await tx.interlocutoryApplication.update({
          where: { id: existing.id },
          data: { iaStatus: ia.iaStatus },
        });
      }
    }
  });
}

async function processJob(job: Job): Promise<void> {
  const { trackedCaseId } = job.data;
  logger.info({ trackedCaseId, jobId: job.id }, 'Processing case check job');

  const trackedCase = await prisma.trackedCase.findUnique({
    where: { id: trackedCaseId },
    include: { user: true },
  });

  if (!trackedCase) {
    logger.warn({ trackedCaseId }, 'Tracked case not found, skipping');
    return;
  }

  if (!trackedCase.isActive) {
    logger.info({ trackedCaseId }, 'Case is inactive, skipping');
    return;
  }

  let freshData: CaseData | null = null;

  try {
    freshData = await fetchCaseStatusByCNR(trackedCase.cnrNumber);
  } catch (err) {
    logger.error({ err, trackedCaseId }, 'Scraper failed');
    // Update lastCheckedAt even on failure so we don't retry too soon
    await prisma.trackedCase.update({
      where: { id: trackedCaseId },
      data: { lastCheckedAt: new Date() },
    });
    throw err; // Let BullMQ retry
  }

  if (!freshData) {
    logger.warn({ trackedCaseId }, 'No data returned from scraper');
    return;
  }

  const changes = detectChanges(trackedCase, freshData);

  // Persist updated data
  await persistCaseData(trackedCaseId, freshData);

  if (changes.length > 0) {
    logger.info({ trackedCaseId, changes: changes.length }, 'Changes detected, creating records');

    // Store change records
    await prisma.statusChange.createMany({
      data: changes.map((c) => ({
        caseId: trackedCaseId,
        changeType: c.changeType,
        oldValue: c.oldValue,
        newValue: c.newValue,
      })),
    });

    // Update lastChangedAt
    await prisma.trackedCase.update({
      where: { id: trackedCaseId },
      data: { lastChangedAt: new Date() },
    });

    // Enqueue notifications
    const notifications = await buildStatusChangeNotifications(
      trackedCase.userId,
      trackedCaseId,
      changes,
      trackedCase.user
    );

    for (const notif of notifications) {
      const created = await prisma.notification.create({ data: notif });
      await notificationQueue.add('send' as string, {
        notificationId: created.id,
        userId: notif.userId,
        caseId: notif.caseId ?? null,
        channel: notif.channel,
        type: notif.type,
        content: notif.content,
      });
    }
  }
}

export function createCaseCheckWorker(): Worker {
  return new Worker(QueueName.CASE_CHECK, processJob, {
    connection: createRedisConnection(),
    concurrency: 1, // NEVER parallelize eCourts scraping
  });
}
