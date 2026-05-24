"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");

jest.mock("../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  http: jest.fn(),
  forRequest: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  })),
}));

jest.mock("../../src/utils/metrics", () => ({
  transactionsIngested: {
    inc: jest.fn(),
  },
}));

jest.mock("../../src/models/Transaction", () => {
  const insertedDocs = [];
  return {
    insertMany: jest.fn(async (docs) => {
      insertedDocs.push(...docs);
      return docs;
    }),
    _insertedDocs: insertedDocs,
  };
});

const { ingestFile } = require("../../src/services/ingestion");
const Transaction = require("../../src/models/Transaction");

function writeTempCSV(content) {
  const tmpPath = path.join(os.tmpdir(), `test_${Date.now()}.csv`);
  fs.writeFileSync(tmpPath, content, "utf-8");
  return tmpPath;
}

afterEach(() => {
  Transaction.insertMany.mockClear();
  Transaction._insertedDocs.length = 0;
});

describe("ingestFile", () => {
  test("parses a clean CSV and flags zero invalid rows", async () => {
    const csv = `transaction_id,timestamp,asset,quantity,price,type,fee,notes
TXN001,2024-01-15T10:30:00Z,BTC,0.5,42000,BUY,10.50,ok
TXN002,2024-01-15T11:00:00Z,ETH,2.0,2500,SELL,5.00,ok
`;
    const tmpPath = writeTempCSV(csv);
    const result = await ingestFile(tmpPath, "user", "run-test-1");

    expect(result.total).toBe(2);
    expect(result.invalid).toBe(0);
    fs.unlinkSync(tmpPath);
  });

  test("flags row with missing timestamp as invalid", async () => {
    const csv = `transaction_id,timestamp,asset,quantity,price,type,fee,notes
TXN001,,BTC,0.5,42000,BUY,10.50,
`;
    const tmpPath = writeTempCSV(csv);
    const result = await ingestFile(tmpPath, "user", "run-test-2");

    expect(result.invalid).toBe(1);
    const doc = Transaction._insertedDocs[0];
    expect(doc.isValid).toBe(false);
    expect(doc.validationErrors).toContain("Missing timestamp");
    fs.unlinkSync(tmpPath);
  });

  test("flags row with invalid date as invalid", async () => {
    const csv = `transaction_id,timestamp,asset,quantity,price,type,fee,notes
TXN001,not-a-date,BTC,0.5,42000,BUY,10.50,
`;
    const tmpPath = writeTempCSV(csv);
    const result = await ingestFile(tmpPath, "user", "run-test-3");

    expect(result.invalid).toBe(1);
    fs.unlinkSync(tmpPath);
  });

  test("normalises Bitcoin alias to BTC", async () => {
    const csv = `transaction_id,timestamp,asset,quantity,price,type,fee,notes
TXN001,2024-01-15T10:30:00Z,Bitcoin,0.5,42000,BUY,10.50,
`;
    const tmpPath = writeTempCSV(csv);
    await ingestFile(tmpPath, "user", "run-test-4");

    const doc = Transaction._insertedDocs[0];
    expect(doc.parsed.asset).toBe("BTC");
    fs.unlinkSync(tmpPath);
  });

  test("flags negative quantity but stores absolute value", async () => {
    const csv = `transaction_id,timestamp,asset,quantity,price,type,fee,notes
TXN001,2024-01-15T10:30:00Z,BTC,-0.5,42000,SELL,10.50,
`;
    const tmpPath = writeTempCSV(csv);
    const result = await ingestFile(tmpPath, "user", "run-test-5");

    const doc = Transaction._insertedDocs[0];
    expect(doc.isValid).toBe(false);
    expect(doc.parsed.quantity).toBe(0.5);
    fs.unlinkSync(tmpPath);
  });

  test("flags row with missing asset as invalid", async () => {
    const csv = `transaction_id,timestamp,asset,quantity,price,type,fee,notes
TXN001,2024-01-15T10:30:00Z,,0.5,42000,BUY,10.50,
`;
    const tmpPath = writeTempCSV(csv);
    const result = await ingestFile(tmpPath, "user", "run-test-6");

    expect(result.invalid).toBe(1);
    fs.unlinkSync(tmpPath);
  });

  test("throws on missing required CSV columns", async () => {
    const csv = `id,ts,coin,amt\nTXN001,2024-01-15T10:30:00Z,BTC,0.5\n`;
    const tmpPath = writeTempCSV(csv);

    await expect(ingestFile(tmpPath, "user", "run-test-7")).rejects.toThrow(
      /missing required columns/i
    );
    fs.unlinkSync(tmpPath);
  });
});