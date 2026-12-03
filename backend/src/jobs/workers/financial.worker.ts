import { Worker, type Job } from "bullmq";
import { env } from "../../config/env.js";
import { parseRedisUrl } from "../../cache/redis.js";
import { JOB_NAMES, QUEUE_NAMES } from "../constants/jobs.constants.js";
import { bonusesService } from "../../modules/bonuses/bonuses.service.js";
import { sentryService } from "../../integrations/sentry/sentry.service.js";

export async function processFinancialJob(job: Job) {
  if (job.name === JOB_NAMES.EXPIRE_DUE_BONUSES) {
    return bonusesService.expireDueBonuses();
  }
  return { ignored: true, jobName: job.name };
}

export function createFinancialWorker(): Worker | null {
  if (env.NODE_ENV === "test" || env.MOCK_INTEGRATIONS) {
    return null;
  }

  const worker = new Worker(QUEUE_NAMES.FINANCIAL, processFinancialJob, {
    connection: parseRedisUrl(env.REDIS_URL),
    concurrency: env.WORKER_FINANCIAL_CONCURRENCY,
  });

  worker.on("failed", (job, error) => {
    sentryService.captureJobError(error, {
      queueName: QUEUE_NAMES.FINANCIAL,
      jobName: job?.name || "unknown",
      jobId: job?.id,
      attemptsMade: job?.attemptsMade,
    });
  });

  return worker;
}
