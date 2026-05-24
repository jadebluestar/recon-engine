"use strict";

const ALIAS_MAP = {
  bitcoin: "BTC", btc: "BTC",
  ethereum: "ETH", eth: "ETH",
  tether: "USDT", usdt: "USDT",
  solana: "SOL", sol: "SOL",
  cardano: "ADA", ada: "ADA",
  "binance coin": "BNB", bnb: "BNB",
  ripple: "XRP", xrp: "XRP",
  polkadot: "DOT", dot: "DOT",
  polygon: "MATIC", matic: "MATIC",
  chainlink: "LINK", link: "LINK",
  litecoin: "LTC", ltc: "LTC",
  avalanche: "AVAX", avax: "AVAX",
  uniswap: "UNI", uni: "UNI",
};

const OPPOSITE_TYPE_MAP = {
  TRANSFER_OUT: "TRANSFER_IN",
  TRANSFER_IN: "TRANSFER_OUT",
  SEND: "RECEIVE",
  RECEIVE: "SEND",
  WITHDRAWAL: "DEPOSIT",
  DEPOSIT: "WITHDRAWAL",
};

function normaliseAsset(asset) {
  if (!asset || typeof asset !== "string") return null;
  const key = asset.trim().toLowerCase();
  return ALIAS_MAP[key] || asset.trim().toUpperCase();
}

function normaliseType(type) {
  if (!type || typeof type !== "string") return null;
  return type.trim().toUpperCase();
}

function typesMatch(typeA, typeB) {
  if (!typeA || !typeB) return false;
  const a = normaliseType(typeA);
  const b = normaliseType(typeB);
  if (a === b) return true;
  return OPPOSITE_TYPE_MAP[a] === b;
}

module.exports = { normaliseAsset, normaliseType, typesMatch };