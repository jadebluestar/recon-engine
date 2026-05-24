"use strict";

require("dotenv").config();
const Joi = require("joi");

const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid("development", "production", "test").default("development"),
  PORT: Joi.number().integer().min(1).max(65535).default(3000),

  MONGODB_URI: Joi.string().uri({ scheme: ["mongodb", "mongodb+srv"] })
    .default("mongodb://localhost:27017/koinx_reconciliation"),

  REDIS_HOST: Joi.string().default("127.0.0.1"),
  REDIS_PORT: Joi.number().integer().default(6379),
  REDIS_PASSWORD: Joi.string().allow("").default(""),

  JWT_SECRET: Joi.string().min(32).default("change_me_to_a_long_random_secret_at_least_32_chars"),
  JWT_EXPIRES_IN: Joi.string().default("1h"),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default("7d"),

  TIMESTAMP_TOLERANCE_SECONDS: Joi.number().positive().default(300),
  QUANTITY_TOLERANCE_PCT: Joi.number().min(0).max(1).default(0.01),

  CACHE_TTL_SECONDS: Joi.number().positive().default(300),
  LOG_LEVEL: Joi.string().valid("error", "warn", "info", "http", "verbose", "debug", "silly").default("info"),
  RATE_LIMIT_WINDOW_MS: Joi.number().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: Joi.number().positive().default(100),
  MAX_FILE_SIZE_MB: Joi.number().positive().default(50),
}).unknown(true);

const { error, value: env } = envSchema.validate(process.env);
if (error) throw new Error(`Configuration validation error: ${error.message}`);

module.exports = {
  server: {
    port: env.PORT,
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === "production",
    isTest: env.NODE_ENV === "test",
  },
  db: {
    uri: env.MONGODB_URI,
    options: { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 45000 },
  },
  redis: {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
  },
  jwt: {
    secret: env.JWT_SECRET,
    expiresIn: env.JWT_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  },
  matching: {
    timestampToleranceSeconds: env.TIMESTAMP_TOLERANCE_SECONDS,
    quantityTolerancePct: env.QUANTITY_TOLERANCE_PCT,
  },
  cache: { ttlSeconds: env.CACHE_TTL_SECONDS },
  logging: { level: env.LOG_LEVEL },
  rateLimit: { windowMs: env.RATE_LIMIT_WINDOW_MS, max: env.RATE_LIMIT_MAX_REQUESTS },
  upload: { maxFileSizeBytes: env.MAX_FILE_SIZE_MB * 1024 * 1024 },
};