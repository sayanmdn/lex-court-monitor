import 'dotenv/config';
import { PgBoss } from 'pg-boss';
import { PrismaClient } from '@prisma/client';

const CASE_ID = 'cmn0m1ot000020sdx7n9n2r1t';

const prisma = new PrismaClient();

async function main() {
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL!, schedule: false });
  await boss.start();

  const countsBefore = await prisma.$queryRaw<{ state: string; count: number }[]>`
    SELECT state, count(*)::int FROM pgboss.job WHERE name = 'case-check' GROUP BY state
  `;
  console.log('Queue counts before:', countsBefore);

  const jobId = await boss.send('case-check', { trackedCaseId: CASE_ID }, {
    id: `casecheck-${CASE_ID}`,
    retryLimit: 0,
  });
  console.log('Job sent:', jobId);

  await new Promise(r => setTimeout(r, 8000));

  const countsAfter = await prisma.$queryRaw<{ state: string; count: number }[]>`
    SELECT state, count(*)::int FROM pgboss.job WHERE name = 'case-check' GROUP BY state
  `;
  console.log('Queue counts after 8s:', countsAfter);

  await boss.stop();
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect())
  .then(() => process.exit(0));
