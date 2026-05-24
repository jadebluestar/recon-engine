"use strict";

const { v4: uuidv4 } = require("uuid");

function requestIdMiddleware(req, res, next) {
  const requestId = req.headers["x-request-id"] || uuidv4();
  req.id = requestId;
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}

module.exports = requestIdMiddleware;