import { combineVerdict, combineVerdictPrev } from "./verdict.js";

// A stock is a *fresh* call today when the combined verdict for the user's
// chosen indicators/method is BUY (or SELL) on the latest bar but was not that
// verdict on the prior bar. prev_direction (per indicator) carries the prior
// bar's state, so this is computed from a single snapshot — no history needed.
export function bucketStocks(daySnapshot, settings) {
  const { decisionIndicators, method } = settings;
  const out = { BUY: [], SELL: [] };
  for (const s of daySnapshot.stocks) {
    const today = combineVerdict(s.signals, decisionIndicators, method);
    if (today !== "BUY" && today !== "SELL") continue;
    const prev = combineVerdictPrev(s.signals, decisionIndicators, method);
    if (prev !== today) out[today].push(s);
  }
  return out;
}
