import 'dotenv/config';
import { Queue } from 'bullmq';
import { createRedisConnection } from '../src/lib/redis';

async function main() {
  const q = new Queue('case-check', { connection: createRedisConnection() });
  const counts = await q.getJobCounts();
  console.log('Queue counts:', counts);

  const failed = await q.getFailed(0, 10);
  for (const job of failed) {
    console.log(`\nFailed job: ${job.id}`);
    console.log('  Reason:', job.failedReason?.slice(0, 200));
  }

  const active = await q.getActive(0, 10);
  for (const job of active) {
    console.log(`\nActive job: ${job.id}`);
  }

  const waiting = await q.getWaiting(0, 10);
  for (const job of waiting) {
    console.log(`\nWaiting job: ${job.id}`);
  }

  await q.close();
}

main().catch(e => { console.error(e); process.exit(1); }).then(() => process.exit(0));
