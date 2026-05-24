"use strict";

const rateLimit = require("express-rate-limit");
const config = require("../config");

const createRateLimiter = (options = {}) => {
  return rateLimit({
    windowMs: options.windowMs || config.rateLimit.windowMs,
    max: options.max || config.rateLimit.max,
    message: { error: "Too many requests, please try again later." },
    standardHeaders: true,
    legacyHeaders: false,
    ...options,
  });
};

module.exports = { createRateLimiter };