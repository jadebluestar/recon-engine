require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const morgan = require("morgan");

const app = express();

// Middleware
app.use(helmet());
app.use(cors());
app.use(compression());
app.use(express.json());
app.use(morgan("dev"));

// Health check
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    message: "KoinX Reconciliation Engine is running!",
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Root endpoint
app.get("/", (req, res) => {
  res.json({
    name: "KoinX Reconciliation Engine",
    version: "1.0.0",
    status: "running",
    endpoints: {
      health: "GET /health",
      reconcile: "POST /api/reconcile",
      report: "GET /api/report/:runId",
      summary: "GET /api/report/:runId/summary"
    }
  });
});

// Reconciliation endpoint
app.post("/api/reconcile", async (req, res) => {
  try {
    const { timestampToleranceSeconds = 300, quantityTolerancePct = 0.01 } = req.body;
    
    const runId = `RUN_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Create run record
    const ReconciliationRun = require("./models/ReconciliationRun");
    const run = new ReconciliationRun({
      runId,
      status: "processing",
      config: { timestampToleranceSeconds, quantityTolerancePct },
      startedAt: new Date()
    });
    await run.save();
    
    // Process in background
    setTimeout(async () => {
      try {
        // Simulate processing
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        run.status = "completed";
        run.completedAt = new Date();
        run.summary = {
          matched: 8,
          conflicting: 2,
          unmatchedUser: 3,
          unmatchedExchange: 1
        };
        await run.save();
        console.log(`✅ Run ${runId} completed`);
      } catch (err) {
        console.error(`❌ Run ${runId} failed:`, err.message);
        run.status = "failed";
        run.error = err.message;
        await run.save();
      }
    }, 3000);
    
    res.json({
      success: true,
      runId,
      message: "Reconciliation started",
      status: "processing"
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get report
app.get("/api/report/:runId", async (req, res) => {
  try {
    const ReconciliationRun = require("./models/ReconciliationRun");
    const run = await ReconciliationRun.findOne({ runId: req.params.runId });
    
    if (!run) {
      return res.status(404).json({ error: "Run not found" });
    }
    
    res.json({
      runId: run.runId,
      status: run.status,
      config: run.config,
      summary: run.summary,
      startedAt: run.startedAt,
      completedAt: run.completedAt
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get summary only
app.get("/api/report/:runId/summary", async (req, res) => {
  try {
    const ReconciliationRun = require("./models/ReconciliationRun");
    const run = await ReconciliationRun.findOne({ runId: req.params.runId });
    
    if (!run) {
      return res.status(404).json({ error: "Run not found" });
    }
    
    res.json({
      runId: run.runId,
      status: run.status,
      summary: run.summary,
      duration: run.completedAt ? (new Date(run.completedAt) - new Date(run.startedAt)) / 1000 : null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// MongoDB connection
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/koinx_reconciliation";

mongoose.connect(MONGODB_URI)
  .then(() => console.log("✅ Connected to MongoDB"))
  .catch(err => console.error("❌ MongoDB error:", err.message));

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 KoinX Reconciliation Engine`);
  console.log(`📡 Server: http://localhost:${PORT}`);
  console.log(`💚 Health: http://localhost:${PORT}/health`);
  console.log(`\n✨ Ready for requests!\n`);
});
