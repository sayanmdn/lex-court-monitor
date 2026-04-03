import 'dotenv/config';
import { Queue } from 'bullmq';
import { createRedisConnection } from '../src/lib/redis';

const CASE_ID = 'cmn0m1ot000020sdx7n9n2r1t';

async function main() {
  const q = new Queue('case-check', { connection: createRedisConnection() });

  const counts = await q.getJobCounts();
  console.log('Queue counts before:', counts);

  const job = await q.add('check', { trackedCaseId: CASE_ID }, {
    jobId: `casecheck-${CASE_ID}`,
    attempts: 1,
  });
  console.log('Job added:', job.id);

  await new Promise(r => setTimeout(r, 8000));

  const counts2 = await q.getJobCounts();
  console.log('Queue counts after 8s:', counts2);

  const state = await job.getState();
  console.log('Job state:', state);

  await q.close();
}

main().catch(e => { console.error(e); process.exit(1); }).then(() => process.exit(0));
