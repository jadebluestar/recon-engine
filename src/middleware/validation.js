"use strict";

const Joi = require("joi");
const ApiResponse = require("../utils/apiResponse");

const validate = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const details = error.details.map((d) => ({ field: d.path.join("."), message: d.message }));
      return ApiResponse.error(res, "Validation failed", 400, "VALIDATION_ERROR", details);
    }
    req.body = value;
    next();
  };
};

const reconcileSchema = Joi.object({
  userFile: Joi.string().optional(),
  exchangeFile: Joi.string().optional(),
  timestampToleranceSeconds: Joi.number().positive().optional(),
  quantityTolerancePct: Joi.number().min(0).max(1).optional(),
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
});

module.exports = { validate, reconcileSchema, loginSchema };