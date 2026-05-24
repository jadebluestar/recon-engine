"use strict";

const { verifyAccessToken } = require("../services/auth");
const { AuthenticationError, AuthorizationError } = require("../utils/errors");
const ApiResponse = require("../utils/apiResponse");

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AuthenticationError("No token provided");
    }

    const token = authHeader.substring(7);
    const user = await verifyAccessToken(token);
    req.user = user;
    next();
  } catch (err) {
    ApiResponse.error(res, err.message, err.statusCode || 401, err.code);
  }
}

function authorize(...permissions) {
  return (req, res, next) => {
    if (!req.user) return ApiResponse.error(res, "Unauthorized", 401);
    const hasPermission = permissions.some((p) => req.user.hasPermission(p));
    if (!hasPermission) {
      return ApiResponse.error(res, "Insufficient permissions", 403);
    }
    next();
  };
}

module.exports = { authenticate, authorize };