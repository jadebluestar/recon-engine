"use strict";

const { Queue } = require("bullmq");
const config = require("../config");
const logger = require("../utils/logger");
const { queueDepth } = require("../utils/metrics");

const QUEUE_NAME = "reconciliation";

let queue = null;

function getQueue() {
  if (queue) return queue;

  queue = new Queue(QUEUE_NAME, {
    connection: {
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
    },
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 500 },
    },
  });

  queue.on("error", (err) =>
    logger.error("BullMQ queue error", { error: err.message })
  );

  return queue;
}

async function enqueueReconciliation(runId, payload) {
  const job = await getQueue().add("reconcile", { runId, ...payload }, {
    jobId: runId,
  });

  getQueue()
    .getWaitingCount()
    .then((n) => queueDepth.set(n))
    .catch(() => {});

  logger.info("Reconciliation job enqueued", { runId, jobId: job.id });
  return job;
}

async function closeQueue() {
  if (queue) {
    await queue.close();
    queue = null;
  }
}

module.exports = { getQueue, enqueueReconciliation, closeQueue, QUEUE_NAME };