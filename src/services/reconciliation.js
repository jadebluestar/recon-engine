"use strict";

const path = require("path");
const { v4: uuidv4 } = require("uuid");
const ReconciliationRun = require("../models/ReconciliationRun");
const config = require("../config");
const logger = require("../utils/logger");

// BullMQ queue setup (simplified - in production would use actual BullMQ)
const DEFAULT_USER_FILE = path.resolve(__dirname, "../../data/user_transactions.csv");
const DEFAULT_EXCHANGE_FILE = path.resolve(__dirname, "../../data/exchange_transactions.csv");

async function createRun(opts = {}) {
  const runId = uuidv4();

  const tolerances = {
    timestampToleranceSeconds: opts.timestampToleranceSeconds ?? config.matching.timestampToleranceSeconds,
    quantityTolerancePct: opts.quantityTolerancePct ?? config.matching.quantityTolerancePct,
  };

  const userFile = opts.userFile || DEFAULT_USER_FILE;
  const exchangeFile = opts.exchangeFile || DEFAULT_EXCHANGE_FILE;

  const run = await ReconciliationRun.create({
    runId,
    triggeredBy: opts.triggeredBy || null,
    status: "pending",
    config: tolerances,
    files: { userFile, exchangeFile },
    statusUpdatedAt: new Date(),
    startedAt: new Date(),
  });

  // Start async processing (in production, enqueue to BullMQ)
  setImmediate(() => {
    processReconciliation(runId, userFile, exchangeFile, tolerances).catch((err) => {
      logger.error("Reconciliation processing failed", { runId, error: err.message });
    });
  });

  logger.info("Reconciliation run created", { runId });
  return runId;
}

async function processReconciliation(runId, userFile, exchangeFile, tolerances) {
  const { ingestAll } = require("./ingestion");
  const { runMatching } = require("./matching");
  const Transaction = require("../models/Transaction");

  const log = logger.forRequest(runId);
  const startTime = Date.now();

  try {
    await ReconciliationRun.updateOne({ runId }, { status: "ingesting", statusUpdatedAt: new Date() });

    const ingestion = await ingestAll(userFile, exchangeFile, runId, log);

    await ReconciliationRun.updateOne({ runId }, { status: "matching", statusUpdatedAt: new Date() });

    const matchSummary = await runMatching(runId, tolerances);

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
      { status: "completed", completedAt: new Date(), statusUpdatedAt: new Date(), summary }
    );

    logger.info("Reconciliation completed", { runId, summary, durationSec: (Date.now() - startTime) / 1000 });
  } catch (err) {
    logger.error("Reconciliation failed", { runId, error: err.message });
    await ReconciliationRun.updateOne(
      { runId },
      { status: "failed", statusUpdatedAt: new Date(), error: err.message }
    );
  }
}

module.exports = { createRun };