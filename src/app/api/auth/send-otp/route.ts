import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { redis } from '@/lib/redis';
import { sendSMS } from '@/notifications/whatsapp';
import { createLogger } from '@/lib/logger';

const logger = createLogger('send-otp');

const schema = z.object({
  phone: z.string().min(10).max(15),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
  }

  const { phone } = parsed.data;

  // Rate limit: max 3 OTPs per phone per 10 minutes
  const rateKey = `otp_rate:${phone}`;
  const count = await redis.incr(rateKey);
  if (count === 1) await redis.expire(rateKey, 600); // 10 min window
  if (count > 3) {
    return NextResponse.json({ error: 'Too many OTP requests. Try again later.' }, { status: 429 });
  }

  // Dev bypass: fixed OTP, no SMS needed
  if (process.env.NODE_ENV === 'development') {
    const devOtp = '000000';
    await redis.setex(`otp:${phone}`, 600, devOtp);
    logger.info({ phone: phone.slice(-4) }, 'DEV: fixed OTP set');
    return NextResponse.json({ success: true, message: 'OTP sent', devOtp });
  }

  // Generate 6-digit OTP
  const otp = String(Math.floor(100000 + Math.random() * 900000));

  // Store in Redis for 10 minutes
  await redis.setex(`otp:${phone}`, 600, otp);

  // Send OTP via SMS
  try {
    await sendSMS(phone, `Your eCourts Tracker OTP is: ${otp}. Valid for 10 minutes.`);
    logger.info({ phone: phone.slice(-4) }, 'OTP sent');
  } catch (err) {
    logger.error({ err }, 'Failed to send OTP');
    return NextResponse.json({ error: 'Failed to send OTP' }, { status: 500 });
  }

  return NextResponse.json({ success: true, message: 'OTP sent' });
}
