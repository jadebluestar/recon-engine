"use strict";

const Transaction = require("../models/Transaction");
const ReportEntry = require("../models/ReportEntry");
const { typesMatch } = require("../utils/assetAliases");
const logger = require("../utils/logger");

function quantityDeltaPct(a, b) {
  if (a === 0 && b === 0) return 0;
  if (a === 0) return Infinity;
  return Math.abs(a - b) / Math.abs(a);
}

function timestampDeltaSeconds(a, b) {
  return Math.abs((a.getTime() - b.getTime()) / 1000);
}

function serialiseTxn(txn) {
  if (!txn) return null;
  const r = txn.raw || {};
  return {
    transactionId: r.transaction_id || null,
    timestamp: r.timestamp || null,
    asset: r.asset || null,
    quantity: r.quantity || null,
    price: r.price || null,
    type: r.type || null,
    fee: r.fee || null,
    notes: r.notes || null,
  };
}

async function runMatching(runId, tolerances) {
  const { timestampToleranceSeconds, quantityTolerancePct } = tolerances;

  logger.info("Starting matching", { runId, tolerances });

  const [userTxns, exchangeTxns] = await Promise.all([
    Transaction.find({ runId, source: "user", isValid: true }).lean(),
    Transaction.find({ runId, source: "exchange", isValid: true }).lean(),
  ]);

  logger.info("Loaded transactions", { runId, userCount: userTxns.length, exchangeCount: exchangeTxns.length });

  const matchedExchangeIds = new Set();
  const reportEntries = [];

  const exchangeById = new Map();
  for (const ex of exchangeTxns) {
    const id = ex.raw?.transaction_id;
    if (id) {
      if (!exchangeById.has(id)) exchangeById.set(id, []);
      exchangeById.get(id).push(ex);
    }
  }

  const unmatchedAfterPass1 = [];

  for (const user of userTxns) {
    const userId = user.raw?.transaction_id;
    const candidates = userId ? exchangeById.get(userId) || [] : [];
    const unusedCandidates = candidates.filter((ex) => !matchedExchangeIds.has(ex._id.toString()));

    if (unusedCandidates.length === 0) {
      unmatchedAfterPass1.push(user);
      continue;
    }

    const ex = unusedCandidates[0];
    matchedExchangeIds.add(ex._id.toString());

    const deltaTs = timestampDeltaSeconds(user.parsed.timestamp, ex.parsed.timestamp);
    const deltaQty = quantityDeltaPct(user.parsed.quantity || 0, ex.parsed.quantity || 0);
    const tsOk = deltaTs <= timestampToleranceSeconds;
    const qtyOk = deltaQty <= quantityTolerancePct;

    if (tsOk && qtyOk) {
      reportEntries.push({
        runId,
        category: "matched",
        reason: "Paired via exact ID match; all fields within tolerance",
        userTransaction: serialiseTxn(user),
        exchangeTransaction: serialiseTxn(ex),
        deltas: { timestampDeltaSeconds: deltaTs, quantityDeltaPct: deltaQty },
      });
    } else {
      const reasons = [];
      if (!tsOk) reasons.push(`Timestamp delta ${deltaTs.toFixed(0)}s exceeds tolerance`);
      if (!qtyOk) reasons.push(`Quantity delta ${(deltaQty * 100).toFixed(4)}% exceeds tolerance`);
      reportEntries.push({
        runId,
        category: "conflicting",
        reason: reasons.join("; "),
        userTransaction: serialiseTxn(user),
        exchangeTransaction: serialiseTxn(ex),
        deltas: { timestampDeltaSeconds: deltaTs, quantityDeltaPct: deltaQty },
      });
    }
  }

  const remainingExchange = exchangeTxns.filter((ex) => !matchedExchangeIds.has(ex._id.toString()));
  remainingExchange.sort((a, b) => (a.parsed?.timestamp?.getTime() ?? 0) - (b.parsed?.timestamp?.getTime() ?? 0));

  for (const user of unmatchedAfterPass1) {
    const userTs = user.parsed?.timestamp;
    const userAsset = user.parsed?.asset;
    const userType = user.parsed?.type;
    const userQty = user.parsed?.quantity;

    if (!userTs || !userAsset || !userType || userQty == null) {
      reportEntries.push({
        runId,
        category: "unmatched_user",
        reason: "Row has invalid/missing fields; cannot attempt proximity match",
        userTransaction: serialiseTxn(user),
        exchangeTransaction: null,
        deltas: {},
      });
      continue;
    }

    const windowMs = timestampToleranceSeconds * 1000;
    const userTime = userTs.getTime();

    let bestMatch = null;
    let bestDeltaTs = Infinity;

    for (const ex of remainingExchange) {
      if (matchedExchangeIds.has(ex._id.toString())) continue;
      const exTs = ex.parsed?.timestamp;
      if (!exTs) continue;
      const deltaTs = Math.abs(exTs.getTime() - userTime);
      if (deltaTs > windowMs) continue;
      if (ex.parsed?.asset !== userAsset) continue;
      if (!typesMatch(userType, ex.parsed?.type)) continue;
      const exQty = ex.parsed?.quantity;
      if (exQty == null) continue;
      const deltaQty = quantityDeltaPct(userQty, exQty);
      if (deltaQty > quantityTolerancePct) continue;
      if (deltaTs < bestDeltaTs) {
        bestDeltaTs = deltaTs;
        bestMatch = ex;
      }
    }

    if (bestMatch) {
      matchedExchangeIds.add(bestMatch._id.toString());
      const deltaTs = timestampDeltaSeconds(userTs, bestMatch.parsed.timestamp);
      const deltaQty = quantityDeltaPct(userQty, bestMatch.parsed.quantity || 0);
      reportEntries.push({
        runId,
        category: "matched",
        reason: "Paired via proximity match; all fields within tolerance",
        userTransaction: serialiseTxn(user),
        exchangeTransaction: serialiseTxn(bestMatch),
        deltas: { timestampDeltaSeconds: deltaTs, quantityDeltaPct: deltaQty },
      });
    } else {
      reportEntries.push({
        runId,
        category: "unmatched_user",
        reason: "No matching exchange transaction found within tolerances",
        userTransaction: serialiseTxn(user),
        exchangeTransaction: null,
        deltas: {},
      });
    }
  }

  for (const ex of exchangeTxns) {
    if (!matchedExchangeIds.has(ex._id.toString())) {
      reportEntries.push({
        runId,
        category: "unmatched_exchange",
        reason: "No matching user transaction found within tolerances",
        userTransaction: null,
        exchangeTransaction: serialiseTxn(ex),
        deltas: {},
      });
    }
  }

  await ReportEntry.insertMany(reportEntries, { ordered: false });

  const summary = reportEntries.reduce(
    (acc, e) => {
      acc[e.category] = (acc[e.category] || 0) + 1;
      return acc;
    },
    { matched: 0, conflicting: 0, unmatched_user: 0, unmatched_exchange: 0 }
  );

  logger.info("Matching complete", { runId, summary });
  return summary;
}

module.exports = { runMatching };