import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createLogger } from '@/lib/logger';

const logger = createLogger('razorpay-webhook');

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';

  // Verify signature
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');

  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    logger.warn('Invalid Razorpay webhook signature');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  const event = JSON.parse(body) as { event: string; payload: Record<string, unknown> };
  logger.info({ event: event.event }, 'Razorpay webhook received');

  switch (event.event) {
    case 'payment.captured':
      // TODO: Upgrade user subscription
      break;
    case 'subscription.charged':
      // TODO: Renew subscription
      break;
    case 'subscription.cancelled':
      // TODO: Downgrade user subscription
      break;
    default:
      logger.debug({ event: event.event }, 'Unhandled Razorpay event');
  }

  return NextResponse.json({ received: true });
}
