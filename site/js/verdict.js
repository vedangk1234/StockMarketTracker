const ALL = ["supertrend", "trend_200d", "adx"];

function directionOf(sig) {
  return sig && sig.direction ? sig.direction : "neutral";
}

export function combineVerdict(signals, decisionIndicators, method) {
  const dirs = decisionIndicators.map((k) => directionOf(signals ? signals[k] : null));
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
      const d = directionOf(signals ? signals[k] : null);
      if (d === "bullish") return "BUY";
      if (d === "bearish") return "SELL";
    }
  }
  return "NO_VERDICT";
}
