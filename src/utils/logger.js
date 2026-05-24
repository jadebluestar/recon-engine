"use strict";

const { createLogger, format, transports } = require("winston");
const config = require("../config");

const productionFormat = format.combine(
  format.timestamp(),
  format.errors({ stack: true }),
  format.splat(),
  format.json()
);

const developmentFormat = format.combine(
  format.colorize(),
  format.timestamp({ format: "HH:mm:ss" }),
  format.errors({ stack: true }),
  format.printf(({ timestamp, level, message, requestId, ...meta }) => {
    const rid = requestId ? ` [${requestId}]` : "";
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
    return `${timestamp}${rid} [${level}]: ${message}${metaStr}`;
  })
);

const logger = createLogger({
  level: config.logging.level,
  format: config.server.isProduction ? productionFormat : developmentFormat,
  transports: [new transports.Console()],
  exitOnError: false,
});

logger.forRequest = (requestId) => logger.child({ requestId });

module.exports = logger;