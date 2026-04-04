import { PgBoss, type Job } from 'pg-boss';
import { prisma } from '@/lib/prisma';
import { QueueName, ChangeType } from '@/config/constants';
import { fetchCaseStatusByCNR } from '@/scraper/ecourts-client';
import { CaseData } from '@/scraper/types';
import { enqueueNotification, type CaseCheckJobData } from './queue';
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
  await prisma.trackedCase.update({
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

  for (const party of data.parties) {
    await prisma.party.upsert({
      where: {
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

  for (const hearing of data.hearings) {
    await prisma.hearing.upsert({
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

  for (const order of data.orders) {
    await prisma.order.upsert({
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

  for (const ia of data.ias) {
    const existing = await prisma.interlocutoryApplication.findFirst({
      where: { caseId: trackedCaseId, iaNumber: ia.iaNumber },
    });
    if (!existing) {
      await prisma.interlocutoryApplication.create({
        data: {
          caseId: trackedCaseId,
          iaNumber: ia.iaNumber,
          iaStatus: ia.iaStatus,
          filingDate: ia.filingDate,
        },
      });
    } else {
      await prisma.interlocutoryApplication.update({
        where: { id: existing.id },
        data: { iaStatus: ia.iaStatus },
      });
    }
  }
}

async function processJob(jobs: Job<CaseCheckJobData>[]): Promise<void> {
  const job = jobs[0];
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
    await prisma.trackedCase.update({
      where: { id: trackedCaseId },
      data: { lastCheckedAt: new Date() },
    });
    throw err; // trigger retry
  }

  if (!freshData) {
    logger.warn({ trackedCaseId }, 'No data returned from scraper');
    return;
  }

  const changes = detectChanges(trackedCase, freshData);
  await persistCaseData(trackedCaseId, freshData);

  if (changes.length > 0) {
    logger.info({ trackedCaseId, changes: changes.length }, 'Changes detected, creating records');

    await prisma.statusChange.createMany({
      data: changes.map((c) => ({
        caseId: trackedCaseId,
        changeType: c.changeType,
        oldValue: c.oldValue,
        newValue: c.newValue,
      })),
    });

    await prisma.trackedCase.update({
      where: { id: trackedCaseId },
      data: { lastChangedAt: new Date() },
    });

    const notifications = await buildStatusChangeNotifications(
      trackedCase.userId,
      trackedCaseId,
      changes,
      trackedCase.user
    );

    for (const notif of notifications) {
      const created = await prisma.notification.create({ data: notif });
      await enqueueNotification({
        notificationId: created.id,
        userId: notif.userId,
        caseId: notif.caseId ?? null,
        channel: notif.channel,
        type: notif.type,
        content: notif.content,
      });
    }
  }

  logger.info({ trackedCaseId, jobId: job.id }, 'Case check completed');
}

export async function registerCaseCheckWorker(boss: PgBoss): Promise<void> {
  await boss.createQueue(QueueName.CASE_CHECK);
  await boss.work<CaseCheckJobData>(QueueName.CASE_CHECK, { localConcurrency: 1, batchSize: 1 }, processJob);
}
