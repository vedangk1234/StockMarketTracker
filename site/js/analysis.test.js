import test from "node:test";
import assert from "node:assert/strict";
import { bucketStocks, computeCallInfo } from "./analysis.js";

const stock = (symbol, close, st) => ({
  symbol, close,
  signals: { supertrend: { direction: st }, trend_200d: { direction: st }, adx: { direction: st } },
});
const day = (date, stocks) => ({ date, stocks });
const SET = { decisionIndicators: ["supertrend", "trend_200d", "adx"], method: "all" };

test("bucketStocks splits by combined verdict", () => {
  const d = day("2026-12-03", [stock("A", 100, "bullish"), stock("B", 50, "bearish"),
    stock("C", 10, "neutral")]);
  const out = bucketStocks(d, SET);
  assert.deepEqual(out.BUY.map((s) => s.symbol), ["A"]);
  assert.deepEqual(out.SELL.map((s) => s.symbol), ["B"]);
  assert.deepEqual(out.NO_VERDICT.map((s) => s.symbol), ["C"]);
});

test("computeCallInfo finds entry date and % since entry", () => {
  const hist = [
    day("2026-12-01", [stock("A", 90, "bearish")]),  // was SELL
    day("2026-12-02", [stock("A", 100, "bullish")]), // turned BUY here (entry)
    day("2026-12-03", [stock("A", 110, "bullish")]), // still BUY today
  ];
  const info = computeCallInfo(hist, "A", SET);
  assert.equal(info.verdict, "BUY");
  assert.equal(info.entryDate, "2026-12-02");
  assert.equal(info.pctSinceEntry, 10);   // (110-100)/100*100
  assert.equal(info.isNewToday, false);   // same as 12-02
});

test("computeCallInfo flags a call that turned today", () => {
  const hist = [
    day("2026-12-02", [stock("A", 100, "bearish")]),
    day("2026-12-03", [stock("A", 105, "bullish")]),
  ];
  const info = computeCallInfo(hist, "A", SET);
  assert.equal(info.verdict, "BUY");
  assert.equal(info.entryDate, "2026-12-03");
  assert.equal(info.pctSinceEntry, 0);
  assert.equal(info.isNewToday, true);
});

test("computeCallInfo returns nulls for NO_VERDICT today", () => {
  const hist = [day("2026-12-03", [stock("A", 100, "neutral")])];
  const info = computeCallInfo(hist, "A", SET);
  assert.equal(info.verdict, "NO_VERDICT");
  assert.equal(info.entryDate, null);
  assert.equal(info.pctSinceEntry, null);
  assert.equal(info.isNewToday, true); // no previous day
});
