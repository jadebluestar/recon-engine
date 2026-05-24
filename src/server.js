require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const csv = require("csv-parse");

const app = express();
app.use(cors());
app.use(express.json());

// Get absolute paths
const DATA_DIR = path.join(__dirname, "..", "data");
const USER_CSV = path.join(DATA_DIR, "user_transactions.csv");
const EXCHANGE_CSV = path.join(DATA_DIR, "exchange_transactions.csv");

console.log(`📂 Data directory: ${DATA_DIR}`);

// MongoDB Schema - Make timestamp more flexible
const TransactionSchema = new mongoose.Schema({
  runId: String,
  source: String,
  transaction_id: String,
  timestamp: { type: Date, default: Date.now },
  asset: String,
  quantity: Number,
  price: Number,
  type: String,
  fee: Number
});

const Transaction = mongoose.model("Transaction", TransactionSchema);

const ReconciliationRun = mongoose.model("ReconciliationRun", new mongoose.Schema({
  runId: String,
  status: String,
  config: Object,
  summary: Object,
  startedAt: Date,
  completedAt: Date,
  error: String
}));

// Helper function to parse timestamp safely
function parseTimestamp(timestampStr) {
  if (!timestampStr) return new Date();
  
  // Try parsing the timestamp
  let date = new Date(timestampStr);
  if (isNaN(date.getTime())) {
    // Try alternative formats
    const formats = [
      timestampStr.replace(' ', 'T'), // Replace space with T
      timestampStr + 'Z', // Add Z if missing
      timestampStr.replace(/\.\d+/, '') // Remove milliseconds
    ];
    
    for (const fmt of formats) {
      date = new Date(fmt);
      if (!isNaN(date.getTime())) break;
    }
  }
  
  return isNaN(date.getTime()) ? new Date() : date;
}

// Parse CSV file
async function parseCSV(filePath, source, runId) {
  const transactions = [];
  
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  
  console.log(`📖 Reading ${source} CSV...`);
  
  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const records = await new Promise((resolve, reject) => {
    csv.parse(fileContent, { columns: true, skip_empty_lines: true, relax_column_count: true }, (err, records) => {
      if (err) reject(err);
      else resolve(records);
    });
  });
  
  for (const row of records) {
    // Skip empty rows
    if (!row.transaction_id || row.transaction_id.trim() === '') continue;
    
    // Normalize asset (Bitcoin -> BTC)
    let asset = row.asset ? row.asset.toUpperCase().trim() : "";
    if (asset === "BITCOIN") asset = "BTC";
    if (asset === "ETHEREUM") asset = "ETH";
    
    // Parse timestamp safely
    const timestamp = parseTimestamp(row.timestamp);
    
    // Parse quantity
    let quantity = 0;
    if (row.quantity) {
      quantity = parseFloat(row.quantity);
      if (isNaN(quantity)) quantity = 0;
    }
    
    transactions.push({
      runId,
      source,
      transaction_id: row.transaction_id.trim(),
      timestamp: timestamp,
      asset: asset,
      quantity: quantity,
      price: row.price ? parseFloat(row.price) : null,
      type: row.type ? row.type.toUpperCase().trim() : "",
      fee: row.fee ? parseFloat(row.fee) : 0
    });
  }
  
  if (transactions.length > 0) {
    await Transaction.insertMany(transactions);
    console.log(`✅ Loaded ${transactions.length} ${source} transactions`);
  }
  return transactions;
}

// Match transactions
async function matchTransactions(userTxns, exchangeTxns, tolerances) {
  let matched = 0;
  let conflicting = 0;
  const usedExchangeIds = new Set();
  
  console.log(`🔍 Matching ${userTxns.length} user vs ${exchangeTxns.length} exchange transactions...`);
  
  for (const user of userTxns) {
    let bestMatch = null;
    let bestScore = 0;
    
    for (const exchange of exchangeTxns) {
      if (usedExchangeIds.has(exchange.transaction_id)) continue;
      
      // Asset must match
      if (user.asset !== exchange.asset) continue;
      
      // Type match (handle TRANSFER_IN/OUT perspective)
      let typeMatch = user.type === exchange.type;
      if (user.type === "TRANSFER_OUT" && exchange.type === "TRANSFER_IN") typeMatch = true;
      if (user.type === "TRANSFER_IN" && exchange.type === "TRANSFER_OUT") typeMatch = true;
      if (!typeMatch) continue;
      
      // Timestamp difference
      const timeDiff = Math.abs(user.timestamp.getTime() - exchange.timestamp.getTime()) / 1000;
      if (timeDiff > tolerances.timestampToleranceSeconds) continue;
      
      // Quantity difference percentage
      const maxQty = Math.max(user.quantity, exchange.quantity);
      const qtyDiff = maxQty > 0 ? Math.abs(user.quantity - exchange.quantity) / maxQty * 100 : 0;
      if (qtyDiff > tolerances.quantityTolerancePct * 100) continue;
      
      // Calculate match score
      const timeScore = 1 - (timeDiff / tolerances.timestampToleranceSeconds);
      const qtyScore = 1 - (qtyDiff / (tolerances.quantityTolerancePct * 100));
      const score = (timeScore * 0.5) + (qtyScore * 0.5);
      
      if (score > bestScore) {
        bestScore = score;
        bestMatch = exchange;
      }
    }
    
    if (bestMatch) {
      usedExchangeIds.add(bestMatch.transaction_id);
      if (bestScore >= 0.8) {
        matched++;
      } else {
        conflicting++;
      }
    }
  }
  
  const unmatchedUser = userTxns.length - (matched + conflicting);
  const unmatchedExchange = exchangeTxns.length - usedExchangeIds.size;
  
  console.log(`📊 Results - Matched:${matched} Conflicting:${conflicting} UserUnmatched:${unmatchedUser} ExchangeUnmatched:${unmatchedExchange}`);
  
  return { matched, conflicting, unmatchedUser, unmatchedExchange };
}

// Process reconciliation in background
async function processReconciliation(runId, timestampToleranceSeconds, quantityTolerancePct) {
  try {
    console.log(`\n🔄 Processing run ${runId}...`);
    
    // Delete old transactions for this run
    await Transaction.deleteMany({ runId });
    
    // Parse CSV files
    const userTxns = await parseCSV(USER_CSV, "user", runId);
    const exchangeTxns = await parseCSV(EXCHANGE_CSV, "exchange", runId);
    
    if (userTxns.length === 0) {
      throw new Error("No user transactions found in CSV");
    }
    if (exchangeTxns.length === 0) {
      throw new Error("No exchange transactions found in CSV");
    }
    
    console.log(`📊 User: ${userTxns.length}, Exchange: ${exchangeTxns.length}`);
    
    // Match transactions
    const summary = await matchTransactions(userTxns, exchangeTxns, {
      timestampToleranceSeconds,
      quantityTolerancePct
    });
    
    // Update run with results
    await ReconciliationRun.updateOne(
      { runId },
      { 
        status: "completed", 
        completedAt: new Date(), 
        summary
      }
    );
    
    console.log(`✅ Run ${runId} completed!\n`);
  } catch (err) {
    console.error(`❌ Run ${runId} failed:`, err.message);
    await ReconciliationRun.updateOne(
      { runId },
      { status: "failed", completedAt: new Date(), error: err.message }
    );
  }
}

// API Endpoints
app.post("/api/reconcile", async (req, res) => {
  try {
    const { timestampToleranceSeconds = 300, quantityTolerancePct = 0.01 } = req.body;
    const runId = `RUN_${Date.now()}_${Math.random().toString(36).substr(2, 8)}`;
    
    console.log(`📝 Creating run: ${runId}`);
    
    const run = new ReconciliationRun({
      runId,
      status: "processing",
      config: { timestampToleranceSeconds, quantityTolerancePct },
      startedAt: new Date()
    });
    await run.save();
    
    // Process asynchronously
    processReconciliation(runId, timestampToleranceSeconds, quantityTolerancePct);
    
    res.json({ success: true, runId, message: "Reconciliation started", status: "processing" });
  } catch (err) {
    console.error("Error creating run:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/report/:runId", async (req, res) => {
  try {
    const run = await ReconciliationRun.findOne({ runId: req.params.runId });
    if (!run) return res.status(404).json({ error: "Run not found" });
    res.json(run);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/report/:runId/summary", async (req, res) => {
  try {
    const run = await ReconciliationRun.findOne({ runId: req.params.runId });
    if (!run) return res.status(404).json({ error: "Run not found" });
    res.json({ 
      runId: run.runId, 
      status: run.status, 
      summary: run.summary || { matched: 0, conflicting: 0, unmatchedUser: 0, unmatchedExchange: 0 },
      completedAt: run.completedAt,
      error: run.error
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", message: "KoinX Reconciliation Engine running!", timestamp: new Date().toISOString() });
});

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

// Start server
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/koinx_reconciliation";

mongoose.connect(MONGODB_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch(err => console.error("❌ MongoDB error:", err.message));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 KoinX Reconciliation Engine`);
  console.log(`📡 Server: http://localhost:${PORT}`);
  console.log(`💚 Health: http://localhost:${PORT}/health`);
  console.log(`\n✨ Ready!\n`);
});
