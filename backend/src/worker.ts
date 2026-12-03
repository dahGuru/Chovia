import { initRedis, disconnectRedis } from "./cache/redis.js";
import { disconnectDatabase } from "./database/prisma.js";
import { startWorkers, stopWorkers } from "./jobs/index.js";
import { outboxDispatcher } from "./jobs/outbox/outbox.dispatcher.js";
import { sentryService } from "./integrations/sentry/sentry.service.js";
import { expoPushService } from "./integrations/expo/expo-push.service.js";
import { bonusesService } from "./modules/bonuses/bonuses.service.js";

sentryService.init();
await initRedis();

const workers = startWorkers();
console.log(`[CHOVIA WORKER] Active workers started: ${workers.length}`);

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

async function shutdown(signal: string) {
  console.log(`[CHOVIA WORKER] Received ${signal}. Shutting down workers...`);
  clearInterval(bonusExpiryTimer);
  await expoPushService.stopReceiptPoller();
  await outboxDispatcher.stop();
  await stopWorkers();
  await disconnectDatabase();
  await disconnectRedis();
  console.log("[CHOVIA WORKER] Workers stopped gracefully.");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
