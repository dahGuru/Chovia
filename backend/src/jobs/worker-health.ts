import { randomUUID } from "node:crypto";
import { redis } from "../cache/redis.js";
import { env } from "../config/env.js";

const HEARTBEAT_TTL_MS = 30_000;
const HEARTBEAT_KEY = `chovia:${env.NODE_ENV}:worker:heartbeat`;
const instanceId = randomUUID();

export async function publishWorkerHeartbeat(): Promise<void> {
  await redis.set(HEARTBEAT_KEY, instanceId, "PX", HEARTBEAT_TTL_MS);
}

export async function isWorkerHeartbeatFresh(): Promise<boolean> {
  try {
    const ttl = await redis.pttl(HEARTBEAT_KEY);
    return ttl > 0;
  } catch {
    return false;
  }
}

export async function clearWorkerHeartbeat(): Promise<void> {
  await redis.eval(
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
    1,
    HEARTBEAT_KEY,
    instanceId,
  );
}
