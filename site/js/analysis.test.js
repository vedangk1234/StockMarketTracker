import test from "node:test";
import assert from "node:assert/strict";
import { bucketStocks } from "./analysis.js";

// st/prev are the supertrend/trend/adx direction TODAY and on the PRIOR bar.
// Here we drive all three indicators the same way for simplicity.
const stock = (symbol, today, prev) => ({
  symbol,
  signals: {
    supertrend: { direction: today, prev_direction: prev },
    trend_200d: { direction: today, prev_direction: prev },
    adx: { direction: today, prev_direction: prev },
  },
});
const day = (stocks) => ({ date: "2026-12-04", stocks });
const SET = { decisionIndicators: ["supertrend", "trend_200d", "adx"], method: "all" };

test("includes a stock that flipped to BUY today", () => {
  const out = bucketStocks(day([stock("A", "bullish", "bearish")]), SET);
  assert.deepEqual(out.BUY.map((s) => s.symbol), ["A"]);
  assert.deepEqual(out.SELL, []);
});

test("excludes a stock that was already BUY yesterday", () => {
  const out = bucketStocks(day([stock("A", "bullish", "bullish")]), SET);
  assert.deepEqual(out.BUY, []);
  assert.deepEqual(out.SELL, []);
});

test("includes a stock that flipped to SELL today", () => {
  const out = bucketStocks(day([stock("A", "bearish", "bullish")]), SET);
  assert.deepEqual(out.SELL.map((s) => s.symbol), ["A"]);
  assert.deepEqual(out.BUY, []);
});

test("a flip from NO_VERDICT to BUY counts as fresh", () => {
  // yesterday neutral/mixed -> NO_VERDICT, today unanimous bullish -> BUY
  const out = bucketStocks(day([stock("A", "bullish", "neutral")]), SET);
  assert.deepEqual(out.BUY.map((s) => s.symbol), ["A"]);
});

test("non-fresh stocks fall into NO_UPDATE", () => {
  const out = bucketStocks(day([stock("A", "neutral", "neutral")]), SET);
  assert.deepEqual(Object.keys(out).sort(), ["BUY", "NO_UPDATE", "SELL"]);
  assert.deepEqual(out.BUY, []);
  assert.deepEqual(out.SELL, []);
  assert.deepEqual(out.NO_UPDATE.map((s) => s.symbol), ["A"]);
});

test("splits a mixed day: fresh flips vs no-update", () => {
  const out = bucketStocks(day([
    stock("UP", "bullish", "bearish"),   // fresh BUY
    stock("DOWN", "bearish", "bullish"), // fresh SELL
    stock("HELD", "bullish", "bullish"), // already BUY -> NO_UPDATE
    stock("FLAT", "neutral", "neutral"), // no verdict -> NO_UPDATE
  ]), SET);
  assert.deepEqual(out.BUY.map((s) => s.symbol), ["UP"]);
  assert.deepEqual(out.SELL.map((s) => s.symbol), ["DOWN"]);
  assert.deepEqual(out.NO_UPDATE.map((s) => s.symbol), ["HELD", "FLAT"]);
});
