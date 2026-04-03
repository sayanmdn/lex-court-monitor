import 'dotenv/config';
import { Queue } from 'bullmq';
import { createRedisConnection } from '../src/lib/redis';

async function main() {
  const q = new Queue('case-check', { connection: createRedisConnection() });
  const delayed = await q.getDelayed(0, 10);
  for (const job of delayed) {
    console.log('Delayed job:', job.id);
    console.log('  Attempts made:', job.attemptsMade);
    console.log('  Failed reason:', job.failedReason?.slice(0, 300));
    console.log('  Stacktrace:', job.stacktrace?.[0]?.slice(0, 400));
  }
  await q.close();
}
main().catch(e => { console.error(e); process.exit(1); }).then(() => process.exit(0));
