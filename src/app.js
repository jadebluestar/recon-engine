"use strict";

require("express-async-errors");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const morgan = require("morgan");
const path = require("path");

const { connectDB } = require("./config/database");
const requestIdMiddleware = require("./middleware/requestId");
const { createRateLimiter } = require("./middleware/rateLimiter");
const { errorHandler, notFoundHandler } = require("./middleware/errorHandler");
const { httpRequestDuration, httpRequestsTotal } = require("./utils/metrics");
const logger = require("./utils/logger");

// Import routes
const authRoutes = require("./routes/auth");
const reconcileRoutes = require("./routes/reconcile");
const metricsRoutes = require("./routes/metrics");

const app = express();

// ============ Security Middleware ============
app.use(helmet({
  contentSecurityPolicy: process.env.NODE_ENV === "production",
  crossOriginEmbedderPolicy: true,
  crossOriginOpenerPolicy: true,
  crossOriginResourcePolicy: true,
  dnsPrefetchControl: true,
  frameguard: true,
  hidePoweredBy: true,
  hsts: true,
  ieNoOpen: true,
  noSniff: true,
  referrerPolicy: true,
  xssFilter: true,
}));

app.use(cors({
  origin: process.env.NODE_ENV === "production" ? process.env.ALLOWED_ORIGINS?.split(",") : "*",
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
}));

app.use(compression());

// ============ Body Parsing ============
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// ============ Request Tracking ============
app.use(requestIdMiddleware);
app.use(createRateLimiter());

// ============ Metrics Middleware ============
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const duration = (Date.now() - start) / 1000;
    const route = req.route?.path || req.path || req.url;
    httpRequestDuration.observe(
      { method: req.method, route, status_code: res.statusCode },
      duration
    );
    httpRequestsTotal.inc({ 
      method: req.method, 
      route, 
      status_code: res.statusCode 
    });
  });
  next();
});

// ============ Logging ============
if (process.env.NODE_ENV !== "test") {
  app.use(morgan("combined", { 
    stream: { 
      write: (msg) => logger.http(msg.trim()) 
    } 
  }));
}

// ============ Static Files (for uploads) ============
app.use("/uploads", express.static(path.join(__dirname, "../uploads")));

// ============ Health Check ============
app.get("/health", (req, res) => {
  res.json({ 
    status: "healthy", 
    timestamp: new Date().toISOString(), 
    requestId: req.id,
    uptime: process.uptime(),
    environment: process.env.NODE_ENV,
  });
});

app.get("/health/ready", async (req, res) => {
  try {
    const mongoose = require("mongoose");
    const isConnected = mongoose.connection.readyState === 1;
    res.json({ 
      ready: isConnected, 
      database: isConnected ? "connected" : "disconnected",
      redis: "checking",
    });
  } catch (err) {
    res.status(503).json({ ready: false, error: err.message });
  }
});

app.get("/health/live", (req, res) => {
  res.json({ live: true, timestamp: new Date().toISOString() });
});

// ============ API Routes ============
app.use("/api", authRoutes);
app.use("/api", reconcileRoutes);
app.use("/api", metricsRoutes);

// ============ Root Route ============
app.get("/", (req, res) => {
  res.json({
    name: "KoinX Transaction Reconciliation Engine",
    version: "1.0.0",
    status: "operational",
    documentation: "/api/docs",
    health: "/health",
  });
});

// ============ API Documentation (simple) ============
app.get("/api/docs", (req, res) => {
  res.json({
    endpoints: {
      auth: {
        register: { method: "POST", path: "/api/auth/register" },
        login: { method: "POST", path: "/api/auth/login" },
        refresh: { method: "POST", path: "/api/auth/refresh" },
        logout: { method: "POST", path: "/api/auth/logout" },
        me: { method: "GET", path: "/api/auth/me" },
      },
      reconciliation: {
        trigger: { method: "POST", path: "/api/reconcile" },
        report: { method: "GET", path: "/api/report/:runId" },
        summary: { method: "GET", path: "/api/report/:runId/summary" },
        unmatched: { method: "GET", path: "/api/report/:runId/unmatched" },
      },
      metrics: {
        metrics: { method: "GET", path: "/api/metrics" },
      },
    },
  });
});

// ============ Error Handlers ============
app.use(notFoundHandler);
app.use(errorHandler);

// ============ Server Start Function ============
async function start() {
  try {
    await connectDB();
    logger.info("Database connected successfully");
    
    const port = process.env.PORT || 3000;
    const server = app.listen(port, () => {
      logger.info(`🚀 Server listening on port ${port}`);
      logger.info(`📊 Environment: ${process.env.NODE_ENV || "development"}`);
      logger.info(`🏥 Health check: http://localhost:${port}/health`);
      logger.info(`📚 API docs: http://localhost:${port}/api/docs`);
    });

    // Graceful shutdown
    const shutdown = async (signal) => {
      logger.info(`${signal} received - starting graceful shutdown`);
      
      server.close(async () => {
        logger.info("HTTP server closed");
        
        const { disconnectDB } = require("./config/database");
        await disconnectDB();
        logger.info("Database disconnected");
        
        // Close Redis connection if needed
        const { getClient } = require("./services/cache");
        const redisClient = getClient();
        if (redisClient) {
          await redisClient.quit();
          logger.info("Redis disconnected");
        }
        
        logger.info("Graceful shutdown complete");
        process.exit(0);
      });
      
      // Force shutdown after 30 seconds
      setTimeout(() => {
        logger.error("Forced shutdown after timeout");
        process.exit(1);
      }, 30000);
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
    
    return server;
  } catch (err) {
    logger.error("Failed to start server", { error: err.message, stack: err.stack });
    process.exit(1);
  }
}

// Start server if run directly
if (require.main === module) {
  start();
}

module.exports = { app, start };