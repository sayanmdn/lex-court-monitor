/**
 * Generate LLM-friendly markdown transcripts for all tracked cases.
 *
 * For each case directory under storage/pdfs/{CNR}/:
 *  - Pulls case metadata from the DB (next hearing, stage, parties, IAs, orders)
 *  - Extracts full text from every order PDF
 *  - Writes storage/transcripts/{CNR}.md (orders newest-first)
 *
 * Run with: npm run generate:transcripts
 * Or a specific CNR: npm run generate:transcripts -- WBWM020020812017
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { generateTranscript } from '../src/lib/transcript';

const prisma = new PrismaClient({ log: ['error'] });

const PDFS_DIR = path.join(process.cwd(), 'storage', 'pdfs');

async function main() {
  const targetCnr = process.argv[2];

  let cnrs: string[];
  if (targetCnr) {
    cnrs = [targetCnr];
  } else {
    if (!fs.existsSync(PDFS_DIR)) {
      console.error(`PDFs directory not found: ${PDFS_DIR}`);
      process.exit(1);
    }
    cnrs = fs
      .readdirSync(PDFS_DIR)
      .filter((name) => fs.statSync(path.join(PDFS_DIR, name)).isDirectory());
  }

  if (cnrs.length === 0) {
    console.log('No cases found.');
    return;
  }

  console.log(`Generating transcripts for ${cnrs.length} case(s)...\n`);
  for (const cnr of cnrs) {
    console.log(`Processing: ${cnr}`);
    try {
      await generateTranscript(cnr);
      console.log(`  Done: storage/transcripts/${cnr}.md`);
    } catch (err) {
      console.warn(`  Skipped: ${(err as Error).message}`);
    }
  }

  await prisma.$disconnect();
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  prisma.$disconnect();
  process.exit(1);
});
