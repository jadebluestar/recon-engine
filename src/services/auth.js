"use strict";

const jwt = require("jsonwebtoken");
const User = require("../models/User");
const config = require("../config");
const { AuthenticationError } = require("../utils/errors");

async function generateTokens(user) {
  const accessToken = jwt.sign(
    { userId: user._id, email: user.email, role: user.role },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );

  const refreshToken = jwt.sign(
    { userId: user._id, version: user.refreshTokenVersion },
    config.jwt.secret,
    { expiresIn: config.jwt.refreshExpiresIn }
  );

  return { accessToken, refreshToken };
}

async function verifyAccessToken(token) {
  try {
    const decoded = jwt.verify(token, config.jwt.secret);
    const user = await User.findById(decoded.userId).select("+passwordChangedAt");
    if (!user || !user.isActive) throw new AuthenticationError("User not found or inactive");
    if (user.passwordChangedAfter(decoded.iat)) throw new AuthenticationError("Password changed recently");
    return user;
  } catch (err) {
    throw new AuthenticationError("Invalid or expired token");
  }
}

async function refreshAccessToken(refreshToken) {
  try {
    const decoded = jwt.verify(refreshToken, config.jwt.secret);
    const user = await User.findById(decoded.userId);
    if (!user || !user.isActive) throw new AuthenticationError("User not found");
    if (decoded.version !== user.refreshTokenVersion) throw new AuthenticationError("Token revoked");
    return generateTokens(user);
  } catch (err) {
    throw new AuthenticationError("Invalid refresh token");
  }
}

module.exports = { generateTokens, verifyAccessToken, refreshAccessToken };