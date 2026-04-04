import 'dotenv/config';
import { PgBoss } from 'pg-boss';
import { PrismaClient } from '@prisma/client';

const CASE_ID = 'cmn0muvvo00040sdxrti71k4c';

const prisma = new PrismaClient();

async function main() {
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL!, schedule: false });
  await boss.start();

  // Remove existing job so we can re-send with same ID
  await prisma.$executeRaw`
    DELETE FROM pgboss.job WHERE id = ${'casecheck-' + CASE_ID}
  `;
  console.log('Removed existing job (if any)');

  const jobId = await boss.send('case-check', { trackedCaseId: CASE_ID }, {
    id: `casecheck-${CASE_ID}`,
    retryLimit: 2,
    retryDelay: 30,
    retryBackoff: true,
  });
  console.log('Job added:', jobId);

  const startTime = Date.now();
  while (Date.now() - startTime < 120_000) {
    await new Promise(r => setTimeout(r, 5000));
    const elapsed = Math.round((Date.now() - startTime) / 1000);

    const rows = await prisma.$queryRaw<{ state: string; count: number }[]>`
      SELECT state, count(*)::int FROM pgboss.job WHERE name = 'case-check' GROUP BY state
    `;
    const stateMap = Object.fromEntries(rows.map(r => [r.state, r.count]));
    console.log(`[${elapsed}s] Counts:`, stateMap);

    const jobRow = await prisma.$queryRaw<{ state: string; output: unknown }[]>`
      SELECT state, output FROM pgboss.job WHERE id = ${'casecheck-' + CASE_ID} LIMIT 1
    `;
    if (jobRow[0]) {
      const { state, output } = jobRow[0];
      console.log(`  Job state: ${state}`);
      if (state === 'failed') console.log('  Failed reason:', JSON.stringify(output));
      if (state === 'completed' || state === 'failed') break;
    }
  }

  await boss.stop();
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect())
  .then(() => process.exit(0));
