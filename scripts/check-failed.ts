import 'dotenv/config';
import { Queue } from 'bullmq';
import { createRedisConnection } from '../src/lib/redis';

async function main() {
  const q = new Queue('case-check', { connection: createRedisConnection() });
  const jobs = await q.getFailed(0, 5);
  for (const job of jobs) {
    console.log('Job:', job.id);
    console.log('Failed reason:', job.failedReason);
    console.log('Stack:', job.stacktrace?.[0]?.slice(0, 800));
    console.log('---');
  }
  await q.close();
}

main().catch(e => { console.error(e); process.exit(1); }).then(() => process.exit(0));
