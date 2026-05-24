"use strict";

const request = require("supertest");
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const { app, start } = require("../../src/app");
const User = require("../../src/models/User");
const ReconciliationRun = require("../../src/models/ReconciliationRun");

let server;
let authToken;
let adminToken;

const userCsvPath = path.join(__dirname, "../../data/user_transactions.csv");
const exchangeCsvPath = path.join(__dirname, "../../data/exchange_transactions.csv");

beforeAll(async () => {
  server = await start();
  await User.deleteMany({});

  // Create admin user
  const adminRes = await request(app)
    .post("/api/auth/register")
    .send({ email: "admin@test.com", password: "admin123", role: "admin" });
  adminToken = adminRes.body.data.accessToken;

  // Create regular user
  const userRes = await request(app)
    .post("/api/auth/register")
    .send({ email: "user@test.com", password: "user123", role: "viewer" });
  authToken = userRes.body.data.accessToken;
});

afterAll(async () => {
  await ReconciliationRun.deleteMany({});
  await User.deleteMany({});
  await mongoose.disconnect();
  if (server) await server.close();
});

describe("Reconciliation API", () => {
  let runId;

  test("POST /api/reconcile - requires authentication", async () => {
    const res = await request(app)
      .post("/api/reconcile")
      .send({});

    expect(res.statusCode).toBe(401);
  });

  test("POST /api/reconcile - starts reconciliation with valid auth", async () => {
    const res = await request(app)
      .post("/api/reconcile")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        timestampToleranceSeconds: 300,
        quantityTolerancePct: 0.01,
      });

    expect(res.statusCode).toBe(202);
    expect(res.body.success).toBe(true);
    expect(res.body.data.runId).toBeDefined();
    runId = res.body.data.runId;
  });

  test("GET /api/report/:runId/summary - returns run status", async () => {
    // Wait a bit for processing to start
    await new Promise((resolve) => setTimeout(resolve, 1000));

    const res = await request(app)
      .get(`/api/report/${runId}/summary`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.runId).toBe(runId);
    expect(["pending", "ingesting", "matching", "completed", "failed"]).toContain(
      res.body.data.status
    );
  });

  test("GET /api/report/:runId - returns full report when completed", async () => {
    // Wait for completion (max 30 seconds)
    let completed = false;
    let attempts = 0;
    while (!completed && attempts < 30) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const summaryRes = await request(app)
        .get(`/api/report/${runId}/summary`)
        .set("Authorization", `Bearer ${adminToken}`);
      if (summaryRes.body.data.status === "completed") {
        completed = true;
      }
      attempts++;
    }

    const res = await request(app)
      .get(`/api/report/${runId}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.summary).toBeDefined();
  });

  test("GET /api/report/:runId?format=csv - returns CSV export", async () => {
    const res = await request(app)
      .get(`/api/report/${runId}?format=csv`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("text/csv");
  });
});