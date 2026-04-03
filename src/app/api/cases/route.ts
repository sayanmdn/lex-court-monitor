import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { enqueueCaseCheck } from '@/jobs/queue';

const CNR_REGEX = /^[A-Z]{4}\d{12}$/;

const addCaseSchema = z.object({
  cnrNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(CNR_REGEX, 'CNR number must be 16 characters: 4 letters followed by 12 digits (e.g. WBWM040015002017)'),
  checkFrequency: z.enum(['DAILY', 'TWICE_DAILY', 'WEEKLY']).default('DAILY'),
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const cases = await prisma.trackedCase.findMany({
    where: { userId: session.user.id, isActive: true },
    include: {
      parties: { orderBy: [{ role: 'asc' }, { partyIndex: 'asc' }] },
      _count: { select: { hearings: true, orders: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(cases);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = addCaseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { cnrNumber, checkFrequency } = parsed.data;

  const existing = await prisma.trackedCase.findFirst({
    where: { userId: session.user.id, cnrNumber },
  });

  if (existing?.isActive) {
    return NextResponse.json(
      { error: 'This case is already being tracked' },
      { status: 409 }
    );
  }

  let trackedCase;
  if (existing) {
    // Reactivate the previously soft-deleted record
    trackedCase = await prisma.trackedCase.update({
      where: { id: existing.id },
      data: { isActive: true, checkFrequency, lastCheckedAt: null },
    });
  } else {
    trackedCase = await prisma.trackedCase.create({
      data: {
        userId: session.user.id,
        cnrNumber,
        checkFrequency,
      },
    });
  }

  // Enqueue immediate first scrape
  await enqueueCaseCheck(trackedCase.id, 0);

  return NextResponse.json(trackedCase, { status: 201 });
}
