import { initRedis, disconnectRedis } from "./cache/redis.js";
import { isWorkerHeartbeatFresh } from "./jobs/worker-health.js";

try {
  await initRedis();
  const healthy = await isWorkerHeartbeatFresh();
  await disconnectRedis();
  if (!healthy) process.exitCode = 1;
} catch {
  await disconnectRedis();
  process.exitCode = 1;
}
