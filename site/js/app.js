import { onAuth, signInWithGoogle, signOut, loadProfile, recoverSessionFromUrl } from "./auth.js";
import { runOnboarding, openSettings } from "./onboarding.js";
import { fetchLatest } from "./data.js";
import { bucketStocks } from "./analysis.js";
import { openChart } from "./chart.js";

const DEFAULTS = {
  chart_overlays: ["supertrend", "trend_200d", "adx"],
  decision_indicators: ["supertrend", "trend_200d", "adx"],
  combine_method: "all",
};
let state = { session: null, prefs: DEFAULTS, latest: null };

const $ = (sel) => document.querySelector(sel);
const money = (v) => (v == null ? "—" : Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const arrow = (dir) => (dir === "bullish" ? "▲" : dir === "bearish" ? "▼" : "·");
const cls = (dir) => (dir === "bullish" ? "g" : dir === "bearish" ? "r" : "n");

function whyHtml(stock) {
  const s = stock.signals || {};
  const parts = [
    `<span class="sig ${cls(s.supertrend?.direction)}">ST ${arrow(s.supertrend?.direction)}</span>`,
    `<span class="sig ${cls(s.trend_200d?.direction)}">200D ${arrow(s.trend_200d?.direction)}</span>`,
    `<span class="sig ${s.adx?.strong ? cls(s.adx.direction) : "n"}">ADX ${s.adx?.adx != null ? Math.round(s.adx.adx) : "–"}${s.adx?.strong ? " " + arrow(s.adx.direction) : ""}</span>`,
  ].join("");
  const f = stock.fundamentals || {};
  const fund = `P/E ${f.pe != null ? Number(f.pe).toFixed(1) : "–"} · MCap ${f.market_cap != null ? (f.market_cap / 1e7).toFixed(0) + " Cr" : "–"}`;
  const news = stock.news && stock.news.url
    ? `<a class="news" href="${stock.news.url}" target="_blank" rel="noopener">${stock.news.headline || "News"} →</a>` : "";
  return `<div class="sigs">${parts}</div><div class="fund">${fund}</div>${news}`;
}

function cardHtml(stock) {
  const tag = stock.in_nifty50 ? "N50" : "N100";
  const chg = stock.open && stock.close ? ((stock.close - stock.open) / stock.open) * 100 : null;
  return `<div class="card" data-sym="${stock.symbol}">
    <div class="chead"><div class="sym">${stock.symbol}</div><div class="ntag">${tag}</div></div>
    <div class="co">${stock.name}</div>
    <div class="pxrow">
      <div class="pxbox"><div class="l">Open</div><div class="v">${money(stock.open)}</div></div>
      <div class="pxbox"><div class="l">Close</div><div class="v">${money(stock.close)}</div></div>
      <div class="pxbox chg ${chg >= 0 ? "up" : "dn"}"><div class="l">Chg</div><div class="v">${chg == null ? "—" : (chg >= 0 ? "+" : "") + chg.toFixed(2) + "%"}</div></div>
    </div>
    <div class="why">${whyHtml(stock)}</div>
  </div>`;
}

function bandHtml(title, cls, stocks, emptyMsg) {
  const count = `<div class="c">${stocks.length} ${stocks.length === 1 ? "stock" : "stocks"}</div>`;
  const header = `<div class="band ${cls}"><div class="label"><span class="star">●</span>${title}</div>${count}</div>`;
  const body = stocks.length
    ? `<div class="grid ${cls}">${stocks.map(cardHtml).join("")}</div>`
    : `<div class="empty muted">${emptyMsg}</div>`;
  return header + body;
}

function render() {
  if (!state.latest) { $("#content").textContent = "No data yet."; return; }
  const buckets = bucketStocks(state.latest, {
    decisionIndicators: state.prefs.decision_indicators, method: state.prefs.combine_method,
  });
  $("#content").classList.remove("center", "muted");
  $("#content").innerHTML =
    bandHtml("BUY · fired today", "buy", buckets.BUY, "No new BUY calls today.") +
    bandHtml("SELL · fired today", "sell", buckets.SELL, "No new SELL calls today.") +
    bandHtml("NO UPDATE", "hold", buckets.NO_UPDATE, "Nothing else today.");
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
  // Fresh-call detection uses each stock's prev_direction inside the latest
  // snapshot, so only the latest snapshot is needed.
  state.latest = await fetchLatest();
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
