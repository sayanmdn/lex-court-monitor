import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const jobs = await prisma.$queryRaw<{ id: string; output: unknown; stacktrace: string[] }[]>`
    SELECT id, output, stacktrace
    FROM pgboss.job
    WHERE name = 'case-check' AND state = 'failed'
    ORDER BY createdon DESC
    LIMIT 5
  `;

  for (const job of jobs) {
    console.log('Job:', job.id);
    console.log('Failed reason:', JSON.stringify(job.output));
    console.log('Stack:', job.stacktrace?.[0]?.slice(0, 800));
    console.log('---');
  }
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect())
  .then(() => process.exit(0));
