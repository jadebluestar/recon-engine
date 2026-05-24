"use strict";

const express = require("express");
const router = express.Router();
const client = require("prom-client");
const { authenticate, authorize } = require("../middleware/auth");
const logger = require("../utils/logger");

// GET /api/metrics - Prometheus metrics endpoint
router.get("/metrics", authenticate, authorize("report:read"), async (req, res) => {
  try {
    res.set("Content-Type", client.register.contentType);
    const metrics = await client.register.metrics();
    res.end(metrics);
  } catch (err) {
    logger.error("Metrics endpoint error", { error: err.message });
    res.status(500).json({ error: "Failed to collect metrics" });
  }
});

module.exports = router;