import { combineVerdict, combineVerdictPrev } from "./verdict.js";

// A stock is a *fresh* call today when the combined verdict for the user's
// chosen indicators/method is BUY (or SELL) on the latest bar but was not that
// verdict on the prior bar. prev_direction (per indicator) carries the prior
// bar's state, so this is computed from a single snapshot — no history needed.
export function bucketStocks(daySnapshot, settings) {
  const { decisionIndicators, method } = settings;
  const out = { BUY: [], SELL: [], NO_UPDATE: [] };
  for (const s of daySnapshot.stocks) {
    const today = combineVerdict(s.signals, decisionIndicators, method);
    const prev = combineVerdictPrev(s.signals, decisionIndicators, method);
    const freshCall = (today === "BUY" || today === "SELL") && prev !== today;
    if (freshCall) out[today].push(s);
    else out.NO_UPDATE.push(s);
  }
  return out;
}
