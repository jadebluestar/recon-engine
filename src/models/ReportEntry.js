"use strict";

const mongoose = require("mongoose");

const txnSnapshotSchema = new mongoose.Schema(
  {
    transactionId: String,
    timestamp: String,
    asset: String,
    quantity: String,
    price: String,
    type: String,
    fee: String,
    notes: String,
  },
  { _id: false }
);

const reportEntrySchema = new mongoose.Schema(
  {
    runId: { type: String, required: true, index: true },

    category: {
      type: String,
      enum: ["matched", "conflicting", "unmatched_user", "unmatched_exchange"],
      required: true,
    },

    reason: { type: String, required: true },

    userTransaction: { type: txnSnapshotSchema, default: null },
    exchangeTransaction: { type: txnSnapshotSchema, default: null },

    deltas: {
      timestampDeltaSeconds: Number,
      quantityDeltaPct: Number,
    },
  },
  { timestamps: true, collection: "report_entries" }
);

reportEntrySchema.index({ runId: 1, category: 1, createdAt: 1 });
reportEntrySchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 90 * 24 * 60 * 60, name: "idx_report_ttl" }
);

module.exports = mongoose.model("ReportEntry", reportEntrySchema);