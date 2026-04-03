import 'dotenv/config';
import { Queue } from 'bullmq';
import { createRedisConnection } from '../src/lib/redis';

const CASE_ID = 'cmn0m1ot000020sdx7n9n2r1t';

async function main() {
  const q = new Queue('case-check', { connection: createRedisConnection() });

  // Remove the existing failed job so we can re-add it
  const existingJob = await q.getJob(`casecheck-${CASE_ID}`);
  if (existingJob) {
    console.log('Removing existing job, state:', await existingJob.getState());
    await existingJob.remove();
  }

  const job = await q.add('check', { trackedCaseId: CASE_ID }, {
    jobId: `casecheck-${CASE_ID}`,
    attempts: 3,
  });
  console.log('Job added:', job.id);

  // Wait for the job to complete (up to 120s)
  const startTime = Date.now();
  while (Date.now() - startTime < 120_000) {
    await new Promise(r => setTimeout(r, 5000));
    const state = await job.getState();
    const counts = await q.getJobCounts();
    console.log(`[${Math.round((Date.now()-startTime)/1000)}s] State: ${state}, Counts:`, counts);
    if (state === 'completed' || state === 'failed') break;
  }

  const finalJob = await q.getJob(`casecheck-${CASE_ID}`);
  if (finalJob) {
    const state = await finalJob.getState();
    console.log('Final state:', state);
    if (state === 'failed') {
      console.log('Failed reason:', finalJob.failedReason);
    }
  }

  await q.close();
}

main().catch(e => { console.error(e); process.exit(1); }).then(() => process.exit(0));
