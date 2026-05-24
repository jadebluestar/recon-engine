"use strict";

const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { generateTokens, refreshAccessToken } = require("../services/auth");
const { authenticate } = require("../middleware/auth");
const { validate } = require("../middleware/validation");
const { registerRequestSchema, loginRequestSchema, refreshTokenSchema } = require("../validators/reconciliationSchemas");
const ApiResponse = require("../utils/apiResponse");
const { ValidationError } = require("../utils/errors");
const logger = require("../utils/logger");

// POST /api/auth/register - Register new user
router.post("/auth/register", validate(registerRequestSchema), async (req, res, next) => {
  try {
    const { email, password, role } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new ValidationError("Email already registered");
    }

    const user = await User.create({ 
      email, 
      password, 
      role: role || "viewer" 
    });
    
    const tokens = await generateTokens(user);

    logger.info("New user registered", { email: user.email, role: user.role });

    ApiResponse.success(res, { 
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
      },
      ...tokens 
    }, 201);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login - Authenticate user
router.post("/auth/login", validate(loginRequestSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    
    const user = await User.findOne({ email }).select("+password");
    
    if (!user) {
      throw new ValidationError("Invalid email or password");
    }
    
    if (!user.isActive) {
      throw new ValidationError("Account is deactivated. Please contact administrator.");
    }
    
    const isValidPassword = await user.verifyPassword(password);
    if (!isValidPassword) {
      throw new ValidationError("Invalid email or password");
    }

    user.lastLoginAt = new Date();
    await user.save();

    const tokens = await generateTokens(user);

    logger.info("User logged in", { email: user.email, userId: user._id });

    ApiResponse.success(res, { 
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
      },
      ...tokens 
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/refresh - Refresh access token
router.post("/auth/refresh", validate(refreshTokenSchema), async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    const tokens = await refreshAccessToken(refreshToken);
    
    ApiResponse.success(res, tokens);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout - Logout user
router.post("/auth/logout", authenticate, async (req, res, next) => {
  try {
    // Increment refresh token version to invalidate all existing refresh tokens
    await User.updateOne(
      { _id: req.user._id }, 
      { $inc: { refreshTokenVersion: 1 } }
    );
    
    logger.info("User logged out", { email: req.user.email, userId: req.user._id });
    
    ApiResponse.success(res, { message: "Logged out successfully" });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me - Get current user info
router.get("/auth/me", authenticate, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    ApiResponse.success(res, { user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;