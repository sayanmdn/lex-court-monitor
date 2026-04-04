import crypto from 'crypto';
import { PDFParse } from 'pdf-parse';
import { prisma } from '@/lib/prisma';
import { r2Upload, r2Download, r2ListKeys } from '@/lib/r2';

function fmt(d: Date | null | undefined): string {
  if (!d) return 'N/A';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
}

async function extractPdfText(buf: Buffer): Promise<string> {
  try {
    const parser = new PDFParse({ data: buf });
    const result = await parser.getText();
    await parser.destroy();
    return result.text.trim();
  } catch (err) {
    return `[PDF text extraction failed: ${(err as Error).message}]`;
  }
}

export async function generateTranscript(cnr: string): Promise<void> {
  const pdfKeys = await r2ListKeys(`pdfs/${cnr}/`);
  const pdfFilenames = pdfKeys
    .map((k) => k.split('/').pop()!)
    .filter((f) => f.endsWith('.pdf'))
    .sort()
    .reverse();

  if (pdfFilenames.length === 0) {
    throw new Error(`No PDFs found in R2 for ${cnr}`);
  }

  const trackedCase = await prisma.trackedCase.findFirst({
    where: { cnrNumber: cnr },
    include: {
      parties: { orderBy: { partyIndex: 'asc' } },
      orders: { orderBy: { orderDate: 'desc' } },
      ias: true,
    },
  });

  const lines: string[] = [];

  const title = trackedCase?.caseTitle ?? cnr;
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`**CNR:** ${cnr}`);

  if (trackedCase) {
    if (trackedCase.judgeName)       lines.push(`**Judge:** ${trackedCase.judgeName}${trackedCase.courtNumber ? `, Court ${trackedCase.courtNumber}` : ''}`);
    if (trackedCase.currentStage)    lines.push(`**Stage:** ${trackedCase.currentStage}`);
    if (trackedCase.caseDisposition) lines.push(`**Disposition:** ${trackedCase.caseDisposition}`);
    if (trackedCase.decisionDate)    lines.push(`**Decision Date:** ${fmt(trackedCase.decisionDate)}`);
    lines.push(`**Next Hearing:** ${fmt(trackedCase.nextHearingDate)}`);
    lines.push(`**Last Hearing:** ${fmt(trackedCase.lastHearingDate)}`);
    lines.push('');

    if (trackedCase.parties.length > 0) {
      lines.push('## Parties');
      for (const p of trackedCase.parties) {
        const adv = p.advocateName ? ` — Adv. ${p.advocateName}` : '';
        lines.push(`- **${p.role}:** ${p.name}${adv}`);
      }
      lines.push('');
    }

    if (trackedCase.ias.length > 0) {
      lines.push('## Interlocutory Applications');
      for (const ia of trackedCase.ias) {
        const filed = ia.filingDate ? ` — Filed: ${fmt(ia.filingDate)}` : '';
        lines.push(`- **${ia.iaNumber}** — Status: ${ia.iaStatus}${filed}`);
      }
      lines.push('');
    }
  } else {
    lines.push('> Case not found in database — metadata unavailable.');
    lines.push('');
  }

  lines.push(`## Orders (${pdfFilenames.length} total, newest first)`);

  for (const filename of pdfFilenames) {
    const dateStr = filename.replace('.pdf', '');
    const pdfBuf = await r2Download(`pdfs/${cnr}/${filename}`);

    const dbOrder = trackedCase?.orders.find(
      (o) => o.orderDate.toISOString().startsWith(dateStr)
    );

    lines.push('');
    lines.push(`### ${dateStr}${dbOrder?.orderDetails ? ` — ${dbOrder.orderDetails}` : ''}`);
    lines.push('');
    lines.push(pdfBuf ? (await extractPdfText(pdfBuf) || '[No text content extracted]') : '[PDF unavailable]');
    lines.push('');
    lines.push('---');
  }

  const body = lines.join('\n');
  const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 8);
  const finalContent = `<!-- version: ${hash} -->\n${body}`;

  await r2Upload(`transcripts/${cnr}.md`, Buffer.from(finalContent, 'utf8'), 'text/markdown');
}
