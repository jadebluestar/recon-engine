"use strict";

const express = require("express");
const router = express.Router();
const { createRun } = require("../services/reconciliation");
const { getFullReport, getSummary, getUnmatched, getRunStatus, toCSV } = require("../services/report");
const { authenticate, authorize } = require("../middleware/auth");
const { validate } = require("../middleware/validation");
const { reconcileRequestSchema } = require("../validators/reconciliationSchemas");
const ApiResponse = require("../utils/apiResponse");
const logger = require("../utils/logger");

// POST /api/reconcile - Trigger a new reconciliation run
router.post("/reconcile", 
  authenticate, 
  authorize("run:create"), 
  validate(reconcileRequestSchema), 
  async (req, res, next) => {
    try {
      const runId = await createRun({
        userFile: req.body.userFile,
        exchangeFile: req.body.exchangeFile,
        timestampToleranceSeconds: req.body.timestampToleranceSeconds,
        quantityTolerancePct: req.body.quantityTolerancePct,
        triggeredBy: { 
          userId: req.user._id, 
          email: req.user.email, 
          role: req.user.role 
        },
      });

      logger.info("Reconciliation run triggered", { 
        runId, 
        userId: req.user._id,
        config: {
          timestampTolerance: req.body.timestampToleranceSeconds,
          quantityTolerance: req.body.quantityTolerancePct,
        }
      });

      ApiResponse.success(res, { 
        runId, 
        status: "pending",
        message: "Reconciliation run started successfully",
        checkStatusUrl: `/api/report/${runId}/summary`
      }, 202);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/report/:runId - Get full reconciliation report
router.get("/report/:runId", 
  authenticate, 
  authorize("report:read"), 
  async (req, res, next) => {
    try {
      const { runId } = req.params;
      const run = await getRunStatus(runId);

      if (!run) {
        return ApiResponse.error(res, `Run ${runId} not found`, 404, "NOT_FOUND");
      }

      if (run.status !== "completed") {
        return ApiResponse.success(res, { 
          runId, 
          status: run.status, 
          message: "Reconciliation run is still processing",
          progress: run.statusUpdatedAt,
          startedAt: run.startedAt,
        }, 200);
      }

      const entries = await getFullReport(runId);

      // CSV export
      if (req.query.format === "csv") {
        const csv = toCSV(entries);
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="reconciliation_report_${runId}.csv"`);
        return res.send(csv);
      }

      ApiResponse.success(res, { 
        runId, 
        status: run.status, 
        config: run.config, 
        summary: run.summary, 
        entries,
        totalEntries: entries.length,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/report/:runId/summary - Get run summary
router.get("/report/:runId/summary", 
  authenticate, 
  authorize("report:read"), 
  async (req, res, next) => {
    try {
      const { runId } = req.params;
      const run = await getRunStatus(runId);

      if (!run) {
        return ApiResponse.error(res, `Run ${runId} not found`, 404, "NOT_FOUND");
      }

      if (run.status !== "completed") {
        return ApiResponse.success(res, { 
          runId, 
          status: run.status, 
          message: "Processing in progress",
          startedAt: run.startedAt,
          elapsedSeconds: run.startedAt ? Math.floor((Date.now() - new Date(run.startedAt)) / 1000) : 0,
        });
      }

      const summary = await getSummary(runId);
      
      ApiResponse.success(res, { 
        runId, 
        status: run.status, 
        config: run.config, 
        summary,
        durationSeconds: run.durationSeconds,
        completedAt: run.completedAt,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/report/:runId/unmatched - Get only unmatched transactions
router.get("/report/:runId/unmatched", 
  authenticate, 
  authorize("report:read"), 
  async (req, res, next) => {
    try {
      const { runId } = req.params;
      const run = await getRunStatus(runId);

      if (!run) {
        return ApiResponse.error(res, `Run ${runId} not found`, 404, "NOT_FOUND");
      }

      if (run.status !== "completed") {
        return ApiResponse.success(res, { 
          runId, 
          status: run.status, 
          message: "Reconciliation not yet complete" 
        });
      }

      const entries = await getUnmatched(runId);

      if (req.query.format === "csv") {
        const csv = toCSV(entries);
        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="unmatched_transactions_${runId}.csv"`);
        return res.send(csv);
      }

      ApiResponse.success(res, { 
        runId, 
        status: run.status, 
        unmatchedCount: entries.length,
        unmatchedUser: entries.filter(e => e.category === "unmatched_user").length,
        unmatchedExchange: entries.filter(e => e.category === "unmatched_exchange").length,
        entries,
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;