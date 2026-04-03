import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { enqueueTranscriptSync } from '@/jobs/queue';

const CNR_REGEX = /^[A-Z]{4}\d{12}$/;
const VERSION_LINE = /^<!-- version: ([a-f0-9]{8}) -->$/m;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ cnr: string }> }
) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const expectedToken = process.env.TRANSCRIPT_API_TOKEN;
  if (!expectedToken) {
    return NextResponse.json(
      { error: 'Server misconfiguration: TRANSCRIPT_API_TOKEN not set' },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get('authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token || token !== expectedToken) {
    return new NextResponse('Unauthorized', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer' },
    });
  }

  // ── CNR validation ────────────────────────────────────────────────────────
  const { cnr } = await params;
  const upperCnr = cnr.toUpperCase();

  if (!CNR_REGEX.test(upperCnr)) {
    return NextResponse.json({ error: 'Invalid CNR number format' }, { status: 400 });
  }

  // ── Check if case exists in our system ───────────────────────────────────
  const trackedCase = await prisma.trackedCase.findFirst({
    where: { cnrNumber: upperCnr },
    select: { id: true, caseTitle: true, lastCheckedAt: true },
  });

  if (!trackedCase) {
    // Case is unknown — enqueue a background sync and respond immediately
    await enqueueTranscriptSync(upperCnr);

    return NextResponse.json(
      {
        status: 'sync_initiated',
        cnr: upperCnr,
        message:
          `Case ${upperCnr} was not found in the local eCourts tracking database. ` +
          `A data sync from the eCourts ecosystem has been initiated. ` +
          `Please retry this request in a few minutes once the sync completes.`,
      },
      { status: 202 }
    );
  }

  // ── Read transcript file ──────────────────────────────────────────────────
  const transcriptPath = path.join(
    process.cwd(),
    'storage',
    'transcripts',
    `${upperCnr}.md`
  );

  if (!fs.existsSync(transcriptPath)) {
    return NextResponse.json(
      {
        status: 'transcript_pending',
        cnr: upperCnr,
        message:
          `Case ${upperCnr} exists in the database but the transcript has not been generated yet. ` +
          `Run \`npm run generate:transcripts\` on the server, or retry shortly.`,
      },
      { status: 404 }
    );
  }

  const content = fs.readFileSync(transcriptPath, 'utf8');

  // Extract version hash and handle conditional requests
  const match = content.match(VERSION_LINE);
  const etag = match ? `"${match[1]}"` : null;

  if (etag) {
    const ifNoneMatch = req.headers.get('if-none-match');
    if (ifNoneMatch === etag) {
      return new NextResponse(null, { status: 304, headers: { ETag: etag } });
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'text/markdown; charset=utf-8',
  };
  if (etag) headers['ETag'] = etag;

  return new NextResponse(content, { status: 200, headers });
}
