const ALL = ["supertrend", "trend_200d", "adx"];

function directionOf(sig, key) {
  return sig && sig[key] ? sig[key] : "neutral";
}

// Combine the chosen indicators into a verdict, reading `key` ("direction" for
// today's state, "prev_direction" for the prior bar's state).
export function combineVerdictBy(signals, decisionIndicators, method, key) {
  const dirs = decisionIndicators.map((k) => directionOf(signals ? signals[k] : null, key));
  const bulls = dirs.filter((d) => d === "bullish").length;
  const bears = dirs.filter((d) => d === "bearish").length;

  if (method === "all") {
    if (bulls === decisionIndicators.length) return "BUY";
    if (bears === decisionIndicators.length) return "SELL";
    return "NO_VERDICT";
  }

  // majority and tiebreak share the core count comparison
  if (bulls > bears) return "BUY";
  if (bears > bulls) return "SELL";

  if (method === "tiebreak" && bulls > 0) {
    // genuine nonzero bull/bear tie: consult indicators not in the chosen set
    const unused = ALL.filter((k) => !decisionIndicators.includes(k));
    for (const k of unused) {
      const d = directionOf(signals ? signals[k] : null, key);
      if (d === "bullish") return "BUY";
      if (d === "bearish") return "SELL";
    }
  }
  return "NO_VERDICT";
}

// Today's verdict (reads each indicator's current `direction`).
export function combineVerdict(signals, decisionIndicators, method) {
  return combineVerdictBy(signals, decisionIndicators, method, "direction");
}

// The prior bar's verdict (reads each indicator's `prev_direction`), used to
// decide whether a call *flipped* today.
export function combineVerdictPrev(signals, decisionIndicators, method) {
  return combineVerdictBy(signals, decisionIndicators, method, "prev_direction");
}
