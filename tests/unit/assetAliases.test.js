"use strict";

const {
  normaliseAsset,
  normaliseType,
  typesMatch,
} = require("../../src/utils/assetAliases");

describe("normaliseAsset", () => {
  test("uppercases unknown tickers", () => {
    expect(normaliseAsset("sol")).toBe("SOL");
    expect(normaliseAsset("xyz")).toBe("XYZ");
  });

  test("maps Bitcoin → BTC", () => {
    expect(normaliseAsset("Bitcoin")).toBe("BTC");
    expect(normaliseAsset("bitcoin")).toBe("BTC");
    expect(normaliseAsset("BTC")).toBe("BTC");
  });

  test("maps Ethereum → ETH", () => {
    expect(normaliseAsset("ethereum")).toBe("ETH");
    expect(normaliseAsset("ETH")).toBe("ETH");
  });

  test("handles null/empty gracefully", () => {
    expect(normaliseAsset(null)).toBeNull();
    expect(normaliseAsset("")).toBeNull();
    expect(normaliseAsset(undefined)).toBeNull();
  });

  test("trims whitespace", () => {
    expect(normaliseAsset("  BTC  ")).toBe("BTC");
    expect(normaliseAsset("  Bitcoin  ")).toBe("BTC");
  });
});

describe("normaliseType", () => {
  test("uppercases type string", () => {
    expect(normaliseType("buy")).toBe("BUY");
    expect(normaliseType("SELL")).toBe("SELL");
    expect(normaliseType("Transfer_OUT")).toBe("TRANSFER_OUT");
  });

  test("returns null for empty input", () => {
    expect(normaliseType("")).toBeNull();
    expect(normaliseType(null)).toBeNull();
  });
});

describe("typesMatch", () => {
  test("exact match returns true", () => {
    expect(typesMatch("BUY", "BUY")).toBe(true);
    expect(typesMatch("SELL", "SELL")).toBe(true);
  });

  test("case-insensitive matching", () => {
    expect(typesMatch("buy", "BUY")).toBe(true);
    expect(typesMatch("SELL", "sell")).toBe(true);
  });

  test("opposite perspectives match", () => {
    expect(typesMatch("TRANSFER_OUT", "TRANSFER_IN")).toBe(true);
    expect(typesMatch("TRANSFER_IN", "TRANSFER_OUT")).toBe(true);
    expect(typesMatch("SEND", "RECEIVE")).toBe(true);
    expect(typesMatch("WITHDRAWAL", "DEPOSIT")).toBe(true);
  });

  test("different non-opposite types do not match", () => {
    expect(typesMatch("BUY", "SELL")).toBe(false);
    expect(typesMatch("BUY", "TRANSFER_IN")).toBe(false);
  });

  test("null inputs return false", () => {
    expect(typesMatch(null, "BUY")).toBe(false);
    expect(typesMatch("BUY", null)).toBe(false);
    expect(typesMatch(null, null)).toBe(false);
  });
});