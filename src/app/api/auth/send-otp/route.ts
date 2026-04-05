import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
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

  // Static admin bypass: skip rate limiting and SMS entirely
  const adminPhone = process.env.STATIC_ADMIN_PHONE;
  const normalize = (p: string) => p.replace(/^\+?91/, '').replace(/\D/g, '');
  if (adminPhone && normalize(phone) === normalize(adminPhone)) {
    logger.info('Admin login: skipping OTP SMS');
    return NextResponse.json({ success: true, message: 'OTP sent' });
  }

  const now = new Date();
  const windowExpiry = new Date(now.getTime() + 10 * 60 * 1000);

  // Rate limit: max 3 OTPs per phone per 10 minutes
  const existing = await prisma.otpToken.findUnique({ where: { phone } });

  let count: number;
  if (!existing || existing.windowExpiresAt < now) {
    count = 1;
    await prisma.otpToken.upsert({
      where: { phone },
      create: { phone, otp: '', expiresAt: now, requestCount: 1, windowExpiresAt: windowExpiry },
      update: { requestCount: 1, windowExpiresAt: windowExpiry },
    });
  } else {
    count = existing.requestCount + 1;
    await prisma.otpToken.update({ where: { phone }, data: { requestCount: count } });
  }

  if (count > 3) {
    return NextResponse.json({ error: 'Too many OTP requests. Try again later.' }, { status: 429 });
  }

  const otpExpiry = new Date(now.getTime() + 10 * 60 * 1000);

  // Dev bypass: fixed OTP, no SMS needed
  if (process.env.NODE_ENV === 'development') {
    const devOtp = '000000';
    await prisma.otpToken.update({ where: { phone }, data: { otp: devOtp, expiresAt: otpExpiry } });
    logger.info({ phone: phone.slice(-4) }, 'DEV: fixed OTP set');
    return NextResponse.json({ success: true, message: 'OTP sent', devOtp });
  }

  // Generate 6-digit OTP
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  await prisma.otpToken.update({ where: { phone }, data: { otp, expiresAt: otpExpiry } });

  try {
    await sendSMS(phone, `Your eCourts Tracker OTP is: ${otp}. Valid for 10 minutes.`);
    logger.info({ phone: phone.slice(-4) }, 'OTP sent');
  } catch (err) {
    logger.error({ err }, 'Failed to send OTP');
    return NextResponse.json({ error: 'Failed to send OTP' }, { status: 500 });
  }

  return NextResponse.json({ success: true, message: 'OTP sent' });
}
