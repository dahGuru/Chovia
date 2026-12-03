import { createServer } from "node:http";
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

let workerReady = true;
const healthServer = createServer((request, response) => {
  if (request.url !== "/health/ready") {
    response.writeHead(404).end();
    return;
  }
  const allWorkersRunning = workers.length === 4 && workers.every((worker) => worker.isRunning());
  const ready = workerReady && allWorkersRunning;
  response.writeHead(ready ? 200 : 503, { "content-type": "application/json" });
  response.end(JSON.stringify({
    status: ready ? "ready" : "unready",
    workers: workers.length,
    running: allWorkersRunning,
    uptime: process.uptime(),
  }));
});
await new Promise<void>((resolve, reject) => {
  healthServer.once("error", reject);
  healthServer.listen(4001, "127.0.0.1", () => {
    healthServer.removeListener("error", reject);
    resolve();
  });
});

console.log(`[CHOVIA WORKER] Active workers ready: ${workers.length}`);

const heartbeatTimer = setInterval(() => {
  void publishWorkerHeartbeat()
    .then(() => {
      workerReady = true;
    })
    .catch((error) => {
      workerReady = false;
      sentryService.captureException(error, { worker: "heartbeat" });
    });
}, 10_000);
heartbeatTimer.unref();

outboxDispatcher.start(10000);
expoPushService.startReceiptPoller(60000);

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
  workerReady = false;
  console.log(`[CHOVIA WORKER] Received ${signal}. Shutting down workers...`);
  clearInterval(heartbeatTimer);
  clearInterval(bonusExpiryTimer);
  try {
    await new Promise<void>((resolve, reject) => {
      healthServer.close((error) => (error ? reject(error) : resolve()));
    });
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
