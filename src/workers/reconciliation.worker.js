"use strict";

const { Worker } = require("bullmq");
const config = require("../config");
const { connectDB, disconnectDB } = require("../config/database");
const ReconciliationRun = require("../models/ReconciliationRun");
const Transaction = require("../models/Transaction");
const { ingestAll } = require("../services/ingestion");
const { runMatching } = require("../services/matching");
const { del: cacheDel } = require("../services/cache");
const { QUEUE_NAME } = require("../services/queue");
const {
  reconciliationRunsTotal,
  reconciliationDuration,
} = require("../utils/metrics");
const logger = require("../utils/logger");

const CONCURRENCY = 2;

async function updateStatus(runId, status) {
  await ReconciliationRun.updateOne(
    { runId },
    { status, statusUpdatedAt: new Date() }
  );
}

async function processJob(job) {
  const { runId, userFile, exchangeFile, tolerances } = job.data;
  const log = logger.forRequest(runId);
  const startTime = Date.now();

  log.info("Worker picked up reconciliation job", { attempt: job.attemptsMade + 1 });

  try {
    await updateStatus(runId, "ingesting");
    await job.updateProgress(10);

    const ingestion = await ingestAll(userFile, exchangeFile, runId, log);
    await job.updateProgress(50);

    await updateStatus(runId, "matching");
    await job.updateProgress(60);

    const matchSummary = await runMatching(runId, tolerances);
    await job.updateProgress(90);

    const [invalidUser, invalidExchange] = await Promise.all([
      Transaction.countDocuments({ runId, source: "user", isValid: false }),
      Transaction.countDocuments({ runId, source: "exchange", isValid: false }),
    ]);

    const summary = {
      totalUser: ingestion.user.total,
      totalExchange: ingestion.exchange.total,
      invalidUser,
      invalidExchange,
      matched: matchSummary.matched,
      conflicting: matchSummary.conflicting,
      unmatchedUser: matchSummary.unmatched_user,
      unmatchedExchange: matchSummary.unmatched_exchange,
    };

    await ReconciliationRun.updateOne(
      { runId },
      {
        status: "completed",
        completedAt: new Date(),
        statusUpdatedAt: new Date(),
        summary,
      }
    );

    await cacheDel(`report:${runId}:*`);

    const durationSec = (Date.now() - startTime) / 1000;
    reconciliationDuration.observe(durationSec);
    reconciliationRunsTotal.inc({ status: "completed" });

    log.info("Reconciliation job completed", { summary, durationSec });
    await job.updateProgress(100);
  } catch (err) {
    const durationSec = (Date.now() - startTime) / 1000;
    reconciliationRunsTotal.inc({ status: "failed" });
    log.error("Reconciliation job failed", { error: err.message, stack: err.stack });

    await ReconciliationRun.updateOne(
      { runId },
      {
        status: "failed",
        statusUpdatedAt: new Date(),
        error: err.message,
      }
    );

    throw err;
  }
}

let worker = null;

async function startWorker() {
  await connectDB();

  worker = new Worker(QUEUE_NAME, processJob, {
    connection: {
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
    },
    concurrency: CONCURRENCY,
    stalledInterval: 30000,
  });

  worker.on("completed", (job) =>
    logger.info("BullMQ job completed", { jobId: job.id })
  );
  worker.on("failed", (job, err) =>
    logger.error("BullMQ job failed", { jobId: job?.id, error: err.message })
  );
  worker.on("stalled", (jobId) =>
    logger.warn("BullMQ job stalled — will be requeued", { jobId })
  );
  worker.on("error", (err) =>
    logger.error("BullMQ worker error", { error: err.message })
  );

  logger.info("Reconciliation worker started", { concurrency: CONCURRENCY });
}

async function stopWorker() {
  if (worker) {
    await worker.close();
    worker = null;
    logger.info("Reconciliation worker stopped");
  }
}

if (require.main === module) {
  startWorker().catch((err) => {
    logger.error("Worker bootstrap failed", { error: err.message });
    process.exit(1);
  });

  const shutdown = async (signal) => {
    logger.info(`${signal} received — stopping worker`);
    await stopWorker();
    await disconnectDB();
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = { startWorker, stopWorker };