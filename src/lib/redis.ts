import IORedis from 'ioredis';

/**
 * BullMQ connection options — uses URL-based config so BullMQ uses its own
 * bundled ioredis (avoids version conflicts between ioredis and bullmq/ioredis).
 */
export function createRedisConnection() {
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port) || 6379,
    password: parsed.password || undefined,
    maxRetriesPerRequest: null as null, // Required by BullMQ
    enableReadyCheck: false,
  };
}

/**
 * General-purpose Redis singleton for caching, OTP storage, pub/sub, etc.
 * Do NOT pass this to BullMQ constructors — use createRedisConnection() instead.
 */
const globalForRedis = globalThis as unknown as { redis: IORedis | undefined };

export const redis =
  globalForRedis.redis ??
  (() => {
    const url = process.env.REDIS_URL || 'redis://localhost:6379';
    return new IORedis(url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
  })();

if (process.env.NODE_ENV !== 'production') {
  globalForRedis.redis = redis;
}
