"use strict";

const mongoose = require("mongoose");
const config = require("./index");
const logger = require("../utils/logger");

let isConnected = false;

async function connectDB() {
  if (isConnected) return;

  mongoose.connection.on("connected", () => {
    logger.info("MongoDB connected", { uri: config.db.uri });
    isConnected = true;
  });

  mongoose.connection.on("error", (err) => {
    logger.error("MongoDB connection error", { error: err.message });
    isConnected = false;
  });

  mongoose.connection.on("disconnected", () => {
    logger.warn("MongoDB disconnected");
    isConnected = false;
  });

  await mongoose.connect(config.db.uri, config.db.options);
}

async function disconnectDB() {
  await mongoose.disconnect();
  isConnected = false;
}

module.exports = { connectDB, disconnectDB };