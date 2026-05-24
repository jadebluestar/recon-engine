"use strict";

const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema(
  {
    runId: { type: String, required: true, index: true },
    source: { type: String, enum: ["user", "exchange"], required: true },

    raw: {
      transaction_id: String,
      timestamp: String,
      asset: String,
      quantity: String,
      price: String,
      type: String,
      fee: String,
      notes: String,
    },

    parsed: {
      transactionId: String,
      timestamp: Date,
      asset: String,
      quantity: Number,
      price: Number,
      type: String,
      fee: Number,
    },

    isValid: { type: Boolean, default: true },
    validationErrors: [String],
  },
  { timestamps: true, collection: "transactions" }
);

// Indexes for query performance
transactionSchema.index({ runId: 1, source: 1, isValid: 1 });
transactionSchema.index({ runId: 1, "parsed.timestamp": 1 });
transactionSchema.index({ runId: 1, "parsed.asset": 1, "parsed.type": 1 });
transactionSchema.index({ "parsed.transactionId": 1 });

module.exports = mongoose.model("Transaction", transactionSchema);