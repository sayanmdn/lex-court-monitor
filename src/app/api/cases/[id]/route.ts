import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  const trackedCase = await prisma.trackedCase.findFirst({
    where: { id, userId: session.user.id },
    include: {
      parties: { orderBy: [{ role: 'asc' }, { partyIndex: 'asc' }] },
      hearings: { orderBy: { hearingDate: 'desc' } },
      orders: { orderBy: { orderDate: 'desc' } },
      ias: true,
      statusChanges: { orderBy: { detectedAt: 'desc' }, take: 20 },
    },
  });

  if (!trackedCase) {
    return NextResponse.json({ error: 'Case not found' }, { status: 404 });
  }

  return NextResponse.json(trackedCase);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

  // Soft delete
  await prisma.trackedCase.update({
    where: { id },
    data: { isActive: false },
  });

  return NextResponse.json({ success: true });
}
