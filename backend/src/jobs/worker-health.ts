import { redis } from "../cache/redis.js";

const HEARTBEAT_KEY = "chovia:worker:heartbeat";
const HEARTBEAT_TTL_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 15_000;

let heartbeatTimer: NodeJS.Timeout | undefined;

export async function startWorkerHeartbeat(): Promise<void> {
  await redis.set(HEARTBEAT_KEY, String(Date.now()), "PX", HEARTBEAT_TTL_MS);
  heartbeatTimer = setInterval(() => {
    void redis
      .set(HEARTBEAT_KEY, String(Date.now()), "PX", HEARTBEAT_TTL_MS)
      .catch((error: unknown) => {
        console.error("[CHOVIA WORKER] Heartbeat update failed.", error);
      });
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref();
}

export async function stopWorkerHeartbeat(): Promise<void> {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = undefined;
  try {
    await redis.del(HEARTBEAT_KEY);
  } catch (error) {
    console.error("[CHOVIA WORKER] Could not clear worker heartbeat.", error);
  }
}

export async function isWorkerHeartbeatFresh(): Promise<boolean> {
  try {
    const value = await redis.get(HEARTBEAT_KEY);
    if (!value) return false;
    const timestamp = Number(value);
    return Number.isFinite(timestamp) && Date.now() - timestamp <= HEARTBEAT_TTL_MS;
  } catch {
    return false;
  }
}
