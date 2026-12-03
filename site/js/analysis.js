import { combineVerdict } from "./verdict.js";

function verdictFor(stock, settings) {
  return combineVerdict(stock.signals, settings.decisionIndicators, settings.method);
}

export function bucketStocks(daySnapshot, settings) {
  const out = { BUY: [], SELL: [], NO_VERDICT: [] };
  for (const s of daySnapshot.stocks) out[verdictFor(s, settings)].push(s);
  return out;
}

function findStock(day, symbol) {
  return day.stocks.find((s) => s.symbol === symbol) || null;
}

export function computeCallInfo(historyAsc, symbol, settings) {
  const today = historyAsc[historyAsc.length - 1];
  const todayStock = today ? findStock(today, symbol) : null;
  const verdict = todayStock ? verdictFor(todayStock, settings) : "NO_VERDICT";

  const prev = historyAsc[historyAsc.length - 2];
  const prevStock = prev ? findStock(prev, symbol) : null;
  const prevVerdict = prevStock ? verdictFor(prevStock, settings) : null;
  const isNewToday = prevVerdict !== verdict;

  if (verdict === "NO_VERDICT" || !todayStock) {
    return { verdict, entryDate: null, pctSinceEntry: null, isNewToday };
  }

  // Scan backwards while the verdict stays the same to find the entry day.
  let entryIndex = historyAsc.length - 1;
  for (let i = historyAsc.length - 2; i >= 0; i--) {
    const st = findStock(historyAsc[i], symbol);
    if (st && verdictFor(st, settings) === verdict) entryIndex = i;
    else break;
  }
  const entryStock = findStock(historyAsc[entryIndex], symbol);
  const entryClose = entryStock ? entryStock.close : null;
  const todayClose = todayStock.close;
  let pct = null;
  if (entryClose && todayClose != null) {
    pct = Math.round(((todayClose - entryClose) / entryClose) * 10000) / 100;
  }
  return { verdict, entryDate: historyAsc[entryIndex].date, pctSinceEntry: pct, isNewToday };
}
