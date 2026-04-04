import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { r2Download } from '@/lib/r2';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ cnr: string; date: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { cnr, date } = await params;

  // Validate params to prevent path traversal
  if (!/^[A-Z]{4}\d{12}$/.test(cnr) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
  }

  // Verify the requesting user actually tracks this case
  const trackedCase = await prisma.trackedCase.findFirst({
    where: { cnrNumber: cnr, userId: session.user.id, isActive: true },
    select: { id: true },
  });

  if (!trackedCase) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const fileBuffer = await r2Download(`pdfs/${cnr}/${date}.pdf`);
  if (!fileBuffer) {
    return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(fileBuffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${cnr}_${date}.pdf"`,
      'Cache-Control': 'private, max-age=86400',
    },
  });
}
