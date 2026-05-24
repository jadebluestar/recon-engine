"use strict";

const logger = require("../utils/logger");
const ApiResponse = require("../utils/apiResponse");
const { AppError } = require("../utils/errors");

function errorHandler(err, req, res, next) {
  logger.error("Unhandled error", {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
    requestId: req.id,
  });

  if (err instanceof AppError) {
    return ApiResponse.error(res, err.message, err.statusCode, err.code);
  }

  const statusCode = err.statusCode || 500;
  const message = process.env.NODE_ENV === "production" && statusCode === 500
    ? "Internal server error"
    : err.message;

  ApiResponse.error(res, message, statusCode);
}

function notFoundHandler(req, res) {
  ApiResponse.error(res, `Route ${req.method} ${req.path} not found`, 404, "NOT_FOUND");
}

module.exports = { errorHandler, notFoundHandler };