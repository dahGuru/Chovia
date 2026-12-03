import { initRedis, disconnectRedis } from "./cache/redis.js";
import { disconnectDatabase } from "./database/prisma.js";
import { startWorkers, stopWorkers } from "./jobs/index.js";
import {
  clearWorkerHeartbeat,
  publishWorkerHeartbeat,
} from "./jobs/worker-health.js";
import { outboxDispatcher } from "./jobs/outbox/outbox.dispatcher.js";
import { sentryService } from "./integrations/sentry/sentry.service.js";
import { expoPushService } from "./integrations/expo/expo-push.service.js";
import { bonusesService } from "./modules/bonuses/bonuses.service.js";

sentryService.init();
await initRedis();

const workers = startWorkers();
if (workers.length !== 4 && (process.env.NODE_ENV === "staging" || process.env.NODE_ENV === "production")) {
  throw new Error(`Expected four active BullMQ workers, found ${workers.length}.`);
}
await Promise.all(workers.map((worker) => worker.waitUntilReady()));
await publishWorkerHeartbeat();

console.log(`[CHOVIA WORKER] Active workers ready: ${workers.length}`);

const heartbeatTimer = setInterval(() => {
  void publishWorkerHeartbeat().catch((error) => {
    sentryService.captureException(error, { worker: "heartbeat" });
  });
}, 10_000);
heartbeatTimer.unref();

// Start continuous outbox dispatch loop (polls pending outbox events every 10s)
outboxDispatcher.start(10000);

// Start continuous Expo push notification receipt poller loop (polls every 60s)
expoPushService.startReceiptPoller(60000);

// Sweep expired non-withdrawable bonus grants every 5 minutes (idempotent)
const bonusExpiryTimer = setInterval(() => {
  void bonusesService.expireDueBonuses().catch((err) => {
    sentryService.captureException(err, { worker: "bonusExpirySweep" });
  });
}, 300_000);
bonusExpiryTimer.unref();

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[CHOVIA WORKER] Received ${signal}. Shutting down workers...`);
  clearInterval(heartbeatTimer);
  clearInterval(bonusExpiryTimer);
  try {
    await clearWorkerHeartbeat();
    await expoPushService.stopReceiptPoller();
    await outboxDispatcher.stop();
    await stopWorkers();
    await disconnectDatabase();
    await disconnectRedis();
    console.log("[CHOVIA WORKER] Workers stopped gracefully.");
    process.exit(0);
  } catch (error) {
    sentryService.captureException(error, { worker: "shutdown" });
    process.exit(1);
  }
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
