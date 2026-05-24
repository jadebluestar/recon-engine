"use strict";

const client = require("prom-client");

const register = new client.Registry();
client.collectDefaultMetrics({ register, prefix: "koinx_" });

const httpRequestDuration = new client.Histogram({
  name: "koinx_http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status_code"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

const httpRequestsTotal = new client.Counter({
  name: "koinx_http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"],
  registers: [register],
});

const reconciliationRunsTotal = new client.Counter({
  name: "koinx_reconciliation_runs_total",
  help: "Total reconciliation runs triggered",
  labelNames: ["status"],
  registers: [register],
});

const reconciliationDuration = new client.Histogram({
  name: "koinx_reconciliation_duration_seconds",
  help: "End-to-end reconciliation run duration",
  buckets: [1, 5, 10, 30, 60, 120, 300],
  registers: [register],
});

const transactionsIngested = new client.Counter({
  name: "koinx_transactions_ingested_total",
  help: "Total transactions ingested",
  labelNames: ["source", "valid"],
  registers: [register],
});

module.exports = {
  register,
  httpRequestDuration,
  httpRequestsTotal,
  reconciliationRunsTotal,
  reconciliationDuration,
  transactionsIngested,
};