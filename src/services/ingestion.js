"use strict";

const fs = require("fs");
const { pipeline: streamPipeline } = require("stream/promises");
const { parse } = require("csv-parse");
const { Transform } = require("stream");
const Transaction = require("../models/Transaction");
const { normaliseAsset, normaliseType } = require("../utils/assetAliases");
const logger = require("../utils/logger");
const { transactionsIngested } = require("../utils/metrics");

const REQUIRED_COLUMNS = ["transaction_id", "timestamp", "asset", "quantity", "type"];
const BATCH_SIZE = 500;

function validateAndParseRow(row) {
  const errors = [];
  const parsed = {};

  parsed.transactionId = row.transaction_id ? String(row.transaction_id).trim() : null;
  if (!parsed.transactionId) errors.push("Missing transaction_id");

  const rawTs = row.timestamp ? String(row.timestamp).trim() : "";
  if (!rawTs) {
    errors.push("Missing timestamp");
    parsed.timestamp = null;
  } else {
    const ts = new Date(rawTs);
    if (isNaN(ts.getTime())) {
      errors.push(`Invalid timestamp: "${rawTs}"`);
      parsed.timestamp = null;
    } else {
      parsed.timestamp = ts;
    }
  }

  const rawAsset = row.asset ? String(row.asset).trim() : "";
  if (!rawAsset) {
    errors.push("Missing asset");
    parsed.asset = null;
  } else {
    parsed.asset = normaliseAsset(rawAsset);
  }

  const rawQty = row.quantity !== undefined ? String(row.quantity).trim() : "";
  if (rawQty === "") {
    errors.push("Missing quantity");
    parsed.quantity = null;
  } else {
    const qty = parseFloat(rawQty);
    if (isNaN(qty)) {
      errors.push(`Non-numeric quantity: "${rawQty}"`);
      parsed.quantity = null;
    } else if (qty < 0) {
      errors.push(`Negative quantity: ${qty} — stored as absolute value`);
      parsed.quantity = Math.abs(qty);
    } else {
      parsed.quantity = qty;
    }
  }

  const rawPrice = row.price !== undefined ? String(row.price).trim() : "";
  if (rawPrice !== "") {
    const price = parseFloat(rawPrice);
    parsed.price = isNaN(price) ? null : price;
    if (isNaN(price)) errors.push(`Non-numeric price: "${rawPrice}"`);
  } else {
    parsed.price = null;
  }

  const rawType = row.type ? String(row.type).trim() : "";
  if (!rawType) {
    errors.push("Missing type");
    parsed.type = null;
  } else {
    parsed.type = normaliseType(rawType);
  }

  const rawFee = row.fee !== undefined ? String(row.fee).trim() : "";
  parsed.fee = rawFee !== "" ? (parseFloat(rawFee) || null) : null;

  return { parsed, errors };
}

async function ingestFile(filePath, source, runId, log = logger) {
  log.info("Starting streaming ingestion", { source, filePath, runId });

  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  let total = 0;
  let invalidCount = 0;
  let headersValidated = false;
  let batch = [];

  const flush = async () => {
    if (batch.length === 0) return;
    await Transaction.insertMany(batch, { ordered: false });
    batch = [];
  };

  const validatorTransform = new Transform({
    objectMode: true,
    async transform(row, _enc, callback) {
      try {
        if (!headersValidated) {
          const cols = Object.keys(row);
          const missing = REQUIRED_COLUMNS.filter((c) => !cols.includes(c));
          if (missing.length > 0) {
            return callback(new Error(`CSV missing required columns: ${missing.join(", ")}`));
          }
          headersValidated = true;
        }

        const { parsed, errors } = validateAndParseRow(row);
        const isValid = errors.length === 0;

        if (!isValid) {
          invalidCount++;
          log.warn("Data quality issue", { source, runId, transaction_id: row.transaction_id, errors });
        }

        total++;
        batch.push({
          runId, source,
          raw: {
            transaction_id: row.transaction_id,
            timestamp: row.timestamp,
            asset: row.asset,
            quantity: row.quantity,
            price: row.price,
            type: row.type,
            fee: row.fee,
            notes: row.notes,
          },
          parsed,
          isValid,
          validationErrors: errors,
        });

        if (batch.length >= BATCH_SIZE) await flush();
        callback();
      } catch (err) {
        callback(err);
      }
    },
    async flush(callback) {
      try {
        await flush();
        callback();
      } catch (err) {
        callback(err);
      }
    },
  });

  const fileStream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
  const parser = parse({ columns: true, skip_empty_lines: true, trim: true, relax_column_count: true });

  await streamPipeline(fileStream, parser, validatorTransform);

  transactionsIngested.inc({ source, valid: "true" }, total - invalidCount);
  transactionsIngested.inc({ source, valid: "false" }, invalidCount);

  log.info("Ingestion complete", { source, runId, total, invalid: invalidCount });
  return { total, invalid: invalidCount };
}

async function ingestAll(userFilePath, exchangeFilePath, runId, log = logger) {
  const [userResult, exchangeResult] = await Promise.all([
    ingestFile(userFilePath, "user", runId, log),
    ingestFile(exchangeFilePath, "exchange", runId, log),
  ]);
  return { user: userResult, exchange: exchangeResult };
}

module.exports = { ingestAll, ingestFile };