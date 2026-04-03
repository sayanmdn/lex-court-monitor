import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { enqueueCaseCheck } from '@/jobs/queue';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  const trackedCase = await prisma.trackedCase.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!trackedCase) {
    return NextResponse.json({ error: 'Case not found' }, { status: 404 });
  }

  await enqueueCaseCheck(id, 0, false); // don't deduplicate — always run on manual refresh

  return NextResponse.json({ success: true, message: 'Case check queued' }, { status: 202 });
}
