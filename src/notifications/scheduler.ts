import cron from 'node-cron';
import { prisma } from '@/lib/prisma';
import { buildTemplate } from './templates';
import { NotificationChannel, NotificationType } from '@/config/constants';
import { createLogger } from '@/lib/logger';
import { enqueueNotification } from '@/jobs/queue';
import type { User } from '@prisma/client';

const logger = createLogger('reminder-scheduler');

interface PendingNotification {
  userId: string;
  caseId: string;
  channel: string;
  type: string;
  content: string;
}

export async function buildStatusChangeNotifications(
  userId: string,
  caseId: string,
  changes: Array<{ changeType: string; oldValue?: string | null; newValue?: string | null }>,
  user: User
): Promise<PendingNotification[]> {
  const notifications: PendingNotification[] = [];

  const trackedCase = await prisma.trackedCase.findUnique({ where: { id: caseId } });
  if (!trackedCase) return notifications;

  const lang = (user.language as 'en' | 'hi') || 'en';

  const caseInfo = {
    cnrNumber: trackedCase.cnrNumber,
    caseTitle: trackedCase.caseTitle,
    nextHearingDate: trackedCase.nextHearingDate,
    currentStage: trackedCase.currentStage,
    judgeName: trackedCase.judgeName,
    courtNumber: trackedCase.courtNumber,
  };

  for (const change of changes) {
    const template = buildTemplate(change.changeType, caseInfo, change, lang);

    if (user.whatsappOptIn) {
      notifications.push({
        userId,
        caseId,
        channel: NotificationChannel.WHATSAPP,
        type: NotificationType.STATUS_CHANGE,
        content: template.body,
      });
    }

    if (user.email) {
      notifications.push({
        userId,
        caseId,
        channel: NotificationChannel.EMAIL,
        type: NotificationType.STATUS_CHANGE,
        content: template.bodyHtml || template.body,
      });
    }
  }

  return notifications;
}

async function scheduleHearingReminders(): Promise<void> {
  const now = new Date();
  const in1Day = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
  const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const formatDateStr = (d: Date) => d.toISOString().split('T')[0];

  const casesWithHearings = await prisma.trackedCase.findMany({
    where: {
      isActive: true,
      nextHearingDate: {
        not: null,
      },
    },
    include: { user: true },
  });

  for (const c of casesWithHearings) {
    if (!c.nextHearingDate) continue;

    const hearingStr = formatDateStr(c.nextHearingDate);
    const daysAway =
      hearingStr === formatDateStr(in1Day) ? 1 : hearingStr === formatDateStr(in3Days) ? 3 : 0;

    if (!daysAway) continue;

    const lang = (c.user.language as 'en' | 'hi') || 'en';
    const caseInfo = {
      cnrNumber: c.cnrNumber,
      caseTitle: c.caseTitle,
      nextHearingDate: c.nextHearingDate,
      currentStage: c.currentStage,
      judgeName: c.judgeName,
      courtNumber: c.courtNumber,
    };

    const template = buildTemplate(
      'HEARING_REMINDER',
      caseInfo,
      { changeType: 'HEARING_REMINDER', newValue: String(daysAway) },
      lang
    );

    // Deduplicate: don't send if already sent today for this case+daysAway combo
    const today = formatDateStr(now);

    const alreadySent = await prisma.reminderDedup.findUnique({
      where: { caseId_daysAway_sentDate: { caseId: c.id, daysAway, sentDate: today } },
    });
    if (alreadySent) continue;

    if (c.user.whatsappOptIn) {
      const notif = await prisma.notification.create({
        data: {
          userId: c.userId,
          caseId: c.id,
          channel: NotificationChannel.WHATSAPP,
          type: NotificationType.HEARING_REMINDER,
          content: template.body,
        },
      });

      await enqueueNotification({
        notificationId: notif.id,
        userId: c.userId,
        caseId: c.id,
        channel: NotificationChannel.WHATSAPP,
        type: NotificationType.HEARING_REMINDER,
        content: template.body,
      });
    }

    await prisma.reminderDedup.create({
      data: { caseId: c.id, daysAway, sentDate: today },
    });
    logger.info({ caseId: c.id, daysAway }, 'Hearing reminder scheduled');
  }
}

export function startHearingReminderScheduler(): cron.ScheduledTask {
  // Run daily at 8 AM IST (2:30 AM UTC)
  return cron.schedule('30 2 * * *', async () => {
    try {
      await scheduleHearingReminders();
    } catch (err) {
      logger.error({ err }, 'Hearing reminder scheduler error');
    }
  });
}
