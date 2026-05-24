"use strict";

const { stringify } = require("csv-stringify/sync");
const ReportEntry = require("../models/ReportEntry");
const Transaction = require("../models/Transaction");
const ReconciliationRun = require("../models/ReconciliationRun");
const logger = require("../utils/logger");

/**
 * Get full report entries for a run
 */
async function getFullReport(runId) {
  const entries = await ReportEntry.find({ runId })
    .sort({ category: 1, createdAt: 1 })
    .lean();
  return entries;
}

/**
 * Get summary counts for a run
 */
async function getSummary(runId) {
  const pipeline = [
    { $match: { runId } },
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ];
  const results = await ReportEntry.aggregate(pipeline);
  
  const summary = { 
    matched: 0, 
    conflicting: 0, 
    unmatched_user: 0, 
    unmatched_exchange: 0 
  };
  
  for (const r of results) {
    summary[r._id] = r.count;
  }

  const [invalidUser, invalidExchange] = await Promise.all([
    Transaction.countDocuments({ runId, source: "user", isValid: false }),
    Transaction.countDocuments({ runId, source: "exchange", isValid: false }),
  ]);
  
  summary.invalidUser = invalidUser;
  summary.invalidExchange = invalidExchange;
  summary.totalValidUser = (summary.matched + summary.conflicting + summary.unmatched_user);
  summary.totalValidExchange = (summary.matched + summary.conflicting + summary.unmatched_exchange);

  return summary;
}

/**
 * Get only unmatched entries
 */
async function getUnmatched(runId) {
  return ReportEntry.find({
    runId,
    category: { $in: ["unmatched_user", "unmatched_exchange"] },
  })
    .sort({ category: 1, createdAt: 1 })
    .lean();
}

/**
 * Get run status
 */
async function getRunStatus(runId) {
  const run = await ReconciliationRun.findOne({ runId }).lean();
  if (!run) return null;
  
  // Add virtual fields
  if (run.startedAt && run.completedAt) {
    run.durationSeconds = (run.completedAt - run.startedAt) / 1000;
  }
  
  return run;
}

/**
 * Convert report entries to CSV
 */
function toCSV(entries) {
  const rows = entries.map((e) => ({
    category: e.category,
    reason: e.reason,
    
    // User side
    user_transaction_id: e.userTransaction?.transactionId ?? "",
    user_timestamp: e.userTransaction?.timestamp ?? "",
    user_asset: e.userTransaction?.asset ?? "",
    user_quantity: e.userTransaction?.quantity ?? "",
    user_price: e.userTransaction?.price ?? "",
    user_type: e.userTransaction?.type ?? "",
    user_fee: e.userTransaction?.fee ?? "",
    user_notes: e.userTransaction?.notes ?? "",
    
    // Exchange side
    exchange_transaction_id: e.exchangeTransaction?.transactionId ?? "",
    exchange_timestamp: e.exchangeTransaction?.timestamp ?? "",
    exchange_asset: e.exchangeTransaction?.asset ?? "",
    exchange_quantity: e.exchangeTransaction?.quantity ?? "",
    exchange_price: e.exchangeTransaction?.price ?? "",
    exchange_type: e.exchangeTransaction?.type ?? "",
    exchange_fee: e.exchangeTransaction?.fee ?? "",
    exchange_notes: e.exchangeTransaction?.notes ?? "",
    
    // Deltas
    timestamp_delta_seconds: e.deltas?.timestampDeltaSeconds ?? "",
    quantity_delta_percentage: e.deltas?.quantityDeltaPct != null ? (e.deltas.quantityDeltaPct * 100).toFixed(4) : "",
  }));

  return stringify(rows, { header: true });
}

module.exports = { 
  getFullReport, 
  getSummary, 
  getUnmatched, 
  getRunStatus, 
  toCSV 
};