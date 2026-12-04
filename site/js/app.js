import { onAuth, signInWithGoogle, signOut, loadProfile, recoverSessionFromUrl } from "./auth.js";
import { runOnboarding, openSettings } from "./onboarding.js";
import { fetchLatest, fetchHistoryAsc, fetchDates } from "./data.js";
import { bucketStocks, computeCallInfo } from "./analysis.js";
import { openChart } from "./chart.js";

const DEFAULTS = {
  chart_overlays: ["supertrend", "trend_200d", "adx"],
  decision_indicators: ["supertrend", "trend_200d", "adx"],
  combine_method: "all",
};
let state = { session: null, prefs: DEFAULTS, latest: null, historyAsc: [] };

const $ = (sel) => document.querySelector(sel);
const money = (v) => (v == null ? "—" : Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function dirTag(sig) {
  if (!sig || sig.direction === "neutral") return `<span class="sig n">·</span>`;
  const up = sig.direction === "bullish";
  return `<span class="sig ${up ? "g" : "r"}">${up ? "▲" : "▼"}</span>`;
}

function whyHtml(stock) {
  const s = stock.signals || {};
  const parts = [
    `<span class="sig ${s.supertrend?.direction === "bullish" ? "g" : s.supertrend?.direction === "bearish" ? "r" : "n"}">ST ${s.supertrend?.direction?.[0]?.toUpperCase() || "–"}</span>`,
    `<span class="sig ${s.trend_200d?.direction === "bullish" ? "g" : s.trend_200d?.direction === "bearish" ? "r" : "n"}">200D ${s.trend_200d?.direction?.[0]?.toUpperCase() || "–"}</span>`,
    `<span class="sig ${s.adx?.strong ? (s.adx.direction === "bullish" ? "g" : "r") : "n"}">ADX ${s.adx?.adx != null ? Math.round(s.adx.adx) : "–"}</span>`,
  ].join("");
  const f = stock.fundamentals || {};
  const fund = `P/E ${f.pe != null ? Number(f.pe).toFixed(1) : "–"} · MCap ${f.market_cap != null ? (f.market_cap / 1e7).toFixed(0) + " Cr" : "–"}`;
  const news = stock.news && stock.news.url
    ? `<a class="news" href="${stock.news.url}" target="_blank" rel="noopener">${stock.news.headline || "News"} →</a>` : "";
  return `<div class="sigs">${parts}</div><div class="fund">${fund}</div>${news}`;
}

function cardHtml(stock) {
  const info = computeCallInfo(state.historyAsc, stock.symbol, {
    decisionIndicators: state.prefs.decision_indicators, method: state.prefs.combine_method,
  });
  const tag = stock.in_nifty50 ? "N50" : "N100";
  const chg = stock.open && stock.close ? ((stock.close - stock.open) / stock.open) * 100 : null;
  const perf = info.pctSinceEntry != null
    ? `<span class="${info.pctSinceEntry >= 0 ? "" : ""}">since ${info.entryDate}: ${info.pctSinceEntry >= 0 ? "+" : ""}${info.pctSinceEntry}%</span>` : "";
  return `<div class="card" data-sym="${stock.symbol}">
    <div class="chead"><div class="sym">${stock.symbol}${info.isNewToday && info.verdict !== "NO_VERDICT" ? '<span class="new">NEW</span>' : ""}</div><div class="ntag">${tag}</div></div>
    <div class="co">${stock.name}</div>
    <div class="pxrow">
      <div class="pxbox"><div class="l">Open</div><div class="v">${money(stock.open)}</div></div>
      <div class="pxbox"><div class="l">Close</div><div class="v">${money(stock.close)}</div></div>
      <div class="pxbox chg ${chg >= 0 ? "up" : "dn"}"><div class="l">Chg</div><div class="v">${chg == null ? "—" : (chg >= 0 ? "+" : "") + chg.toFixed(2) + "%"}</div></div>
    </div>
    <div class="why">${whyHtml(stock)}<div class="fund">${perf}</div></div>
  </div>`;
}

function bandHtml(title, cls, stocks) {
  if (!stocks.length) return "";
  const cards = stocks.map(cardHtml).join("");
  return `<div class="band ${cls}"><div class="label"><span class="star">●</span>${title}</div><div class="c">${stocks.length} stocks</div></div><div class="grid ${cls}">${cards}</div>`;
}

function render() {
  if (!state.latest) { $("#content").textContent = "No data yet."; return; }
  const buckets = bucketStocks(state.latest, {
    decisionIndicators: state.prefs.decision_indicators, method: state.prefs.combine_method,
  });
  $("#content").classList.remove("center", "muted");
  $("#content").innerHTML =
    bandHtml("BUY", "buy", buckets.BUY) +
    bandHtml("SELL", "sell", buckets.SELL) +
    bandHtml("NO VERDICT", "hold", buckets.NO_VERDICT);
  $("#content").querySelectorAll(".card").forEach((el) =>
    el.addEventListener("click", () => openChart(el.dataset.sym, state.prefs.chart_overlays)));
  $("#dateStrip").innerHTML = `<b>Snapshot</b> <a class="on">${state.latest.date}</a>`;
}

function renderAuth() {
  const area = $("#authArea");
  if (state.session) {
    area.innerHTML = `<button class="topbtn" id="settingsBtn">Settings</button> <button class="topbtn" id="signoutBtn">Sign out</button>`;
    $("#settingsBtn").onclick = async () => {
      const profile = await loadProfile(state.session.user.id);
      state.prefs = await openSettings(state.session.user.id, profile);
      render();
    };
    $("#signoutBtn").onclick = () => signOut();
  } else {
    area.innerHTML = `<button class="topbtn" id="signinBtn">Sign in with Google</button>`;
    $("#signinBtn").onclick = () => signInWithGoogle();
  }
}

async function loadData() {
  state.latest = await fetchLatest();
  if (state.latest) {
    // Prefer the published date index (no 404 probing); fall back to guessing
    // recent calendar dates if no index.json is present.
    const dates = await fetchDates();
    const wanted = dates && dates.length
      ? dates.slice(-25)
      : recentDateGuesses(state.latest.date, 25);
    state.historyAsc = await fetchHistoryAsc(wanted);
    if (!state.historyAsc.length) state.historyAsc = [state.latest];
  }
}

// Produce candidate YYYY-MM-DD strings for the N days before+including `date`.
// fetchHistoryAsc silently drops the ones with no snapshot file (weekends/holidays).
function recentDateGuesses(date, n) {
  const out = [];
  const d = new Date(date + "T00:00:00Z");
  for (let i = 0; i < n; i++) {
    const dd = new Date(d); dd.setUTCDate(d.getUTCDate() - i);
    out.push(dd.toISOString().slice(0, 10));
  }
  return out;
}

// Guard so onboarding runs once per signed-in user, not once per auth event
// (getSession + the onAuth INITIAL_SESSION/SIGNED_IN replay would double it).
let handledUserId = null;
let handling = false;

async function handleSession(session) {
  state.session = session;
  if (!session) {
    handledUserId = null;
    state.prefs = DEFAULTS;
    renderAuth();
    render();
    return;
  }
  const uid = session.user.id;
  if (handling || uid === handledUserId) {
    renderAuth();
    return;
  }
  handling = true;
  try {
    const profile = await loadProfile(uid);
    state.prefs = await runOnboarding(uid, profile);
    handledUserId = uid;
  } finally {
    handling = false;
  }
  renderAuth();
  render();
}

async function init() {
  // Recover from a returning OAuth redirect even if the client flagged a stale
  // flow-state error — pulls the session straight from the URL hash.
  await recoverSessionFromUrl();
  renderAuth();
  await loadData();
  render();
  // Single source of truth for auth: onAuth replays the current session
  // immediately (INITIAL_SESSION) and fires again on real sign-in/out.
  onAuth((session) => handleSession(session));
}

init();
