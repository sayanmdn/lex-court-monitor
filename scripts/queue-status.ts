import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const counts = await prisma.$queryRaw<{ name: string; state: string; count: bigint }[]>`
    SELECT name, state, count(*)::int
    FROM pgboss.job
    WHERE name = 'case-check'
    GROUP BY name, state
    ORDER BY state
  `;
  console.log('Queue counts:');
  for (const row of counts) console.log(`  ${row.state}: ${row.count}`);

  const failed = await prisma.$queryRaw<{ id: string; output: unknown; retrycount: number }[]>`
    SELECT id, output, retrycount
    FROM pgboss.job
    WHERE name = 'case-check' AND state = 'failed'
    ORDER BY createdon DESC
    LIMIT 10
  `;
  for (const job of failed) {
    console.log(`\nFailed job: ${job.id} (retries: ${job.retrycount})`);
    console.log('  Output:', JSON.stringify(job.output)?.slice(0, 200));
  }

  const active = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM pgboss.job WHERE name = 'case-check' AND state = 'active'
  `;
  for (const job of active) console.log(`\nActive job: ${job.id}`);

  const waiting = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM pgboss.job WHERE name = 'case-check' AND state = 'created'
  `;
  for (const job of waiting) console.log(`\nWaiting job: ${job.id}`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect())
  .then(() => process.exit(0));
