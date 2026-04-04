import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const jobs = await prisma.$queryRaw<{ id: string; retrycount: number; output: unknown; stacktrace: string[]; startafter: Date }[]>`
    SELECT id, retrycount, output, stacktrace, startafter
    FROM pgboss.job
    WHERE name = 'case-check' AND state = 'retry'
    ORDER BY startafter ASC
    LIMIT 10
  `;

  for (const job of jobs) {
    console.log('Delayed/retry job:', job.id);
    console.log('  Retries so far:', job.retrycount);
    console.log('  Retry after:', job.startafter);
    console.log('  Failed reason:', JSON.stringify(job.output)?.slice(0, 300));
    console.log('  Stacktrace:', job.stacktrace?.[0]?.slice(0, 400));
  }
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect())
  .then(() => process.exit(0));
