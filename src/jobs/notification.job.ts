import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '@/lib/redis';
import { prisma } from '@/lib/prisma';
import { QueueName, NotificationChannel } from '@/config/constants';
import { sendWhatsApp } from '@/notifications/whatsapp';
import { sendEmail } from '@/notifications/email';
import { sendPushNotification } from '@/notifications/push';
import { createLogger } from '@/lib/logger';

const logger = createLogger('notification-job');

async function processNotification(job: Job): Promise<void> {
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

    throw err; // Let BullMQ retry
  }
}

export function createNotificationWorker(): Worker {
  return new Worker(QueueName.NOTIFICATION, processNotification, {
    connection: createRedisConnection(),
    concurrency: 5, // Notifications can be parallel
  });
}
