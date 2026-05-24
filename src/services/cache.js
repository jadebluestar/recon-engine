"use strict";

const { createClient } = require("ioredis");
const config = require("../config");
const logger = require("../utils/logger");
const { cacheHitsTotal, cacheMissesTotal } = require("../utils/metrics");

let client = null;
let isReady = false;

function getClient() {
  if (client) return client;

  client = createClient({
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.password,
    retryStrategy: (times) => Math.min(times * 200, 30000),
    enableOfflineQueue: false,
    lazyConnect: true,
  });

  client.on("connect", () => {
    isReady = true;
    logger.info("Redis connected");
  });
  client.on("error", (err) => {
    isReady = false;
    logger.warn("Redis error — cache unavailable", { error: err.message });
  });
  client.on("reconnecting", () => logger.info("Redis reconnecting…"));

  client.connect().catch((err) =>
    logger.warn("Redis initial connect failed", { error: err.message })
  );

  return client;
}

async function set(key, value, ttl = config.cache.ttlSeconds) {
  if (!isReady) return;
  try {
    await getClient().set(key, JSON.stringify(value), "EX", ttl);
  } catch (err) {
    logger.warn("Cache set failed", { key, error: err.message });
  }
}

async function get(key, keyPrefix = "default") {
  if (!isReady) return null;
  try {
    const raw = await getClient().get(key);
    if (raw === null) {
      cacheMissesTotal.inc({ key_prefix: keyPrefix });
      return null;
    }
    cacheHitsTotal.inc({ key_prefix: keyPrefix });
    return JSON.parse(raw);
  } catch (err) {
    logger.warn("Cache get failed", { key, error: err.message });
    return null;
  }
}

async function del(pattern) {
  if (!isReady) return;
  try {
    const cl = getClient();
    if (!pattern.includes("*")) {
      await cl.del(pattern);
      return;
    }
    let cursor = "0";
    do {
      const [nextCursor, keys] = await cl.scan(cursor, "MATCH", pattern, "COUNT", 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        await cl.del(...keys);
      }
    } while (cursor !== "0");
  } catch (err) {
    logger.warn("Cache del failed", { pattern, error: err.message });
  }
}

async function getOrSet(key, fn, ttl, prefix = "default") {
  const cached = await get(key, prefix);
  if (cached !== null) return cached;
  const value = await fn();
  await set(key, value, ttl);
  return value;
}

async function disconnect() {
  if (client) {
    await client.quit();
    isReady = false;
    client = null;
  }
}

module.exports = { set, get, del, getOrSet, disconnect, getClient };