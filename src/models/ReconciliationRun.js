const mongoose = require("mongoose");

const reconciliationRunSchema = new mongoose.Schema({
  runId: { type: String, required: true, unique: true },
  status: { 
    type: String, 
    enum: ["pending", "processing", "completed", "failed"], 
    default: "pending" 
  },
  config: {
    timestampToleranceSeconds: { type: Number, default: 300 },
    quantityTolerancePct: { type: Number, default: 0.01 }
  },
  summary: {
    matched: { type: Number, default: 0 },
    conflicting: { type: Number, default: 0 },
    unmatchedUser: { type: Number, default: 0 },
    unmatchedExchange: { type: Number, default: 0 }
  },
  error: String,
  startedAt: { type: Date, default: Date.now },
  completedAt: Date
}, { timestamps: true });

module.exports = mongoose.model("ReconciliationRun", reconciliationRunSchema);
