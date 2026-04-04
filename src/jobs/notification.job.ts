import { PgBoss, type Job } from 'pg-boss';
import { prisma } from '@/lib/prisma';
import { QueueName, NotificationChannel } from '@/config/constants';
import { sendWhatsApp } from '@/notifications/whatsapp';
import { sendEmail } from '@/notifications/email';
import { sendPushNotification } from '@/notifications/push';
import { createLogger } from '@/lib/logger';
import type { NotificationJobData } from './queue';

const logger = createLogger('notification-job');

async function processNotification(jobs: Job<NotificationJobData>[]): Promise<void> {
  const job = jobs[0];
  const { notificationId, channel } = job.data;
  logger.info({ notificationId, channel }, 'Processing notification');

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: { user: true, case: true },
  });

  if (!notification) {
    logger.warn({ notificationId }, 'Notification not found');
    return;
  }

  if (notification.status === 'SENT') {
    logger.info({ notificationId }, 'Already sent, skipping');
    return;
  }

  try {
    switch (channel) {
      case NotificationChannel.WHATSAPP:
        await sendWhatsApp(notification.user.phone, notification.content);
        break;

      case NotificationChannel.EMAIL:
        if (!notification.user.email) {
          logger.warn({ notificationId }, 'No email address for user, skipping');
          return;
        }
        await sendEmail(notification.user.email, 'Case Update', notification.content);
        break;

      case NotificationChannel.PUSH:
        await sendPushNotification(notification.userId, notification.content);
        break;

      default:
        logger.warn({ channel }, 'Unknown notification channel');
        return;
    }

    await prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'SENT', sentAt: new Date() },
    });

    logger.info({ notificationId }, 'Notification sent successfully');
  } catch (err) {
    logger.error({ err, notificationId }, 'Failed to send notification');

    await prisma.notification.update({
      where: { id: notificationId },
      data: { status: 'FAILED' },
    });

    throw err; // trigger retry
  }
}

export async function registerNotificationWorker(boss: PgBoss): Promise<void> {
  await boss.createQueue(QueueName.NOTIFICATION);
  await boss.work<NotificationJobData>(QueueName.NOTIFICATION, { localConcurrency: 5, batchSize: 1 }, processNotification);
}
