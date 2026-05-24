"use strict";

const Joi = require("joi");

const reconcileRequestSchema = Joi.object({
  userFile: Joi.string().optional(),
  exchangeFile: Joi.string().optional(),
  timestampToleranceSeconds: Joi.number().positive().min(1).max(86400).optional(),
  quantityTolerancePct: Joi.number().min(0).max(1).optional(),
});

const loginRequestSchema = Joi.object({
  email: Joi.string().email().required().max(255),
  password: Joi.string().min(8).max(128).required(),
});

const registerRequestSchema = Joi.object({
  email: Joi.string().email().required().max(255),
  password: Joi.string().min(8).max(128).required(),
  role: Joi.string().valid("admin", "analyst", "viewer").optional(),
});

const refreshTokenSchema = Joi.object({
  refreshToken: Joi.string().required(),
});

module.exports = {
  reconcileRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  refreshTokenSchema,
};