import test from "node:test";
import assert from "node:assert/strict";
import { combineVerdict, combineVerdictPrev } from "./verdict.js";

const S = (st, tr, adx) => ({
  supertrend: st === null ? null : { direction: st },
  trend_200d: tr === null ? null : { direction: tr },
  adx: adx === null ? null : { direction: adx },
});
const ALL3 = ["supertrend", "trend_200d", "adx"];

test("all: unanimous bullish -> BUY", () => {
  assert.equal(combineVerdict(S("bullish","bullish","bullish"), ALL3, "all"), "BUY");
});
test("all: unanimous bearish -> SELL", () => {
  assert.equal(combineVerdict(S("bearish","bearish","bearish"), ALL3, "all"), "SELL");
});
test("all: any disagreement/neutral -> NO_VERDICT", () => {
  assert.equal(combineVerdict(S("bullish","bullish","neutral"), ALL3, "all"), "NO_VERDICT");
  assert.equal(combineVerdict(S("bullish","bearish","bullish"), ALL3, "all"), "NO_VERDICT");
});
test("all: single chosen indicator decides", () => {
  assert.equal(combineVerdict(S("bearish","bullish","bullish"), ["supertrend"], "all"), "SELL");
});
test("majority: 2 bull 1 bear -> BUY", () => {
  assert.equal(combineVerdict(S("bullish","bullish","bearish"), ALL3, "majority"), "BUY");
});
test("majority: tie -> NO_VERDICT", () => {
  assert.equal(combineVerdict(S("bullish","bearish","neutral"), ALL3, "majority"), "NO_VERDICT");
});
test("tiebreak: 2 chosen clash -> unused 3rd breaks it", () => {
  // choose supertrend+trend_200d, they clash; adx (unused) is bearish -> SELL
  assert.equal(
    combineVerdict(S("bullish","bearish","bearish"), ["supertrend","trend_200d"], "tiebreak"),
    "SELL");
});
test("tiebreak: 2 chosen clash, unused neutral -> NO_VERDICT", () => {
  assert.equal(
    combineVerdict(S("bullish","bearish","neutral"), ["supertrend","trend_200d"], "tiebreak"),
    "NO_VERDICT");
});
test("tiebreak: no clash behaves like majority", () => {
  assert.equal(combineVerdict(S("bullish","bullish","bearish"), ALL3, "tiebreak"), "BUY");
});
test("tiebreak: all neutral is not a clash -> NO_VERDICT (no consult)", () => {
  assert.equal(combineVerdict(S("neutral","neutral","bullish"),
    ["supertrend","trend_200d"], "tiebreak"), "NO_VERDICT");
});
test("null indicator counts as neutral", () => {
  assert.equal(combineVerdict(S(null,"bullish","bullish"), ALL3, "all"), "NO_VERDICT");
  assert.equal(combineVerdict(S(null,"bullish","bullish"), ALL3, "majority"), "BUY");
});

// --- prev_direction path (combineVerdictPrev) ---
const SP = (st, tr, adx) => ({
  supertrend: { direction: "neutral", prev_direction: st },
  trend_200d: { direction: "neutral", prev_direction: tr },
  adx: { direction: "neutral", prev_direction: adx },
});

test("prev: reads prev_direction, not direction", () => {
  assert.equal(combineVerdictPrev(SP("bullish","bullish","bullish"), ALL3, "all"), "BUY");
  assert.equal(combineVerdictPrev(SP("bearish","bearish","bearish"), ALL3, "all"), "SELL");
});
test("prev: missing prev_direction counts as neutral", () => {
  // S() objects only have `direction`, so prev view sees all neutral
  assert.equal(combineVerdictPrev(S("bullish","bullish","bullish"), ALL3, "majority"), "NO_VERDICT");
});
test("prev: respects method (majority)", () => {
  assert.equal(combineVerdictPrev(SP("bullish","bullish","bearish"), ALL3, "majority"), "BUY");
});
