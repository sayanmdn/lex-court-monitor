import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const take = Number(req.nextUrl.searchParams.get('limit') ?? 20);
  const skip = Number(req.nextUrl.searchParams.get('offset') ?? 0);

  const notifications = await prisma.notification.findMany({
    where: { userId: session.user.id },
    orderBy: { sentAt: 'desc' },
    take,
    skip,
    include: {
      case: {
        select: { cnrNumber: true, caseTitle: true },
      },
    },
  });

  return NextResponse.json(notifications);
}
