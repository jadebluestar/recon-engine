"use strict";

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const ROLES = Object.freeze({
  ADMIN: "admin",
  ANALYST: "analyst",
  VIEWER: "viewer",
});

const PERMISSIONS = Object.freeze({
  [ROLES.ADMIN]: ["run:create", "run:read", "report:read", "user:manage"],
  [ROLES.ANALYST]: ["run:create", "run:read", "report:read"],
  [ROLES.VIEWER]: ["run:read", "report:read"],
});

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Invalid email format"],
      index: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      select: false,
    },
    role: { type: String, enum: Object.values(ROLES), default: ROLES.VIEWER },
    isActive: { type: Boolean, default: true, index: true },
    lastLoginAt: Date,
    passwordChangedAt: Date,
    refreshTokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true, collection: "users" }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 12);
  if (!this.isNew) this.passwordChangedAt = new Date(Date.now() - 1000);
  next();
});

userSchema.methods.verifyPassword = async function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.hasPermission = function (permission) {
  return (PERMISSIONS[this.role] || []).includes(permission);
};

userSchema.methods.passwordChangedAfter = function (jwtIssuedAt) {
  if (this.passwordChangedAt) {
    return this.passwordChangedAt.getTime() / 1000 > jwtIssuedAt;
  }
  return false;
};

userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.refreshTokenVersion;
  return obj;
};

userSchema.statics.ROLES = ROLES;
userSchema.statics.PERMISSIONS = PERMISSIONS;

module.exports = mongoose.model("User", userSchema);