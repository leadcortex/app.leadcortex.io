// src/server/security/redis.server.ts

import { Redis } from "ioredis";

let redis: Redis | undefined;

export function getRedis(): Redis {
  if (redis) return redis;
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required.");
  redis = new Redis(url, {
    connectTimeout: 2_000,
    commandTimeout: 1_000,
    maxRetriesPerRequest: 1,
  });
  redis.on("error", () => undefined);
  return redis;
}
