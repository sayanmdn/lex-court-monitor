import { PgBoss } from 'pg-boss';

const g = globalThis as unknown as { bossPromise: Promise<PgBoss> | undefined };

export function getBoss(): Promise<PgBoss> {
  if (!g.bossPromise) {
    const boss = new PgBoss({
      connectionString: process.env.DATABASE_URL!,
      schedule: false, // we use node-cron, not pg-boss scheduling
    });
    g.bossPromise = boss.start().then(() => boss);
  }
  return g.bossPromise!;
}
