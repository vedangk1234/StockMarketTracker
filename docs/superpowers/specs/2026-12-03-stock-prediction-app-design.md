# Stock Market Prediction App — Design Spec

**Date:** 2026-12-03
**Status:** Approved (design), pending implementation plan

---

## 1. Summary

A free, **end-of-day (EOD)** web app that analyzes **NIFTY 50 + NIFTY 100**
stocks each day after the Indian market closes and shows each user — based on
*their own chosen indicators* — which stocks are **BUY / SELL / No verdict**,
along with the reason ("why"), basic fundamentals, a relevant news link, and a
static EOD candlestick chart.

- **No live data.** No intraday charts or live prices. Only the day's open,
  close, verdict, and supporting context are shown.
- **Multi-user.** Any Google account can log in (not a fixed whitelist).
- **Per-user verdicts.** Each user selects which indicators drive their calls
  and how those indicators combine.
- **Not financial advice.** A disclaimer is always visible. This is a
  decision-support and visualization tool, not a proven profitable system.

---

## 2. Core architectural decision

**The daily job precomputes each indicator's signal; the browser combines them
per user.**

- The 5pm batch job does NOT decide a single verdict. For every stock it computes
  and stores **each indicator's independent signal** (bullish / bearish / neutral).
- The logged-in browser combines the user's *chosen* indicators into that user's
  personal BUY / SELL / No-verdict, using the user's chosen combination method.

This keeps all heavy work in the free batch job and makes per-user
personalization cheap client-side math — no paid server, no per-user compute.

---

## 3. Scope

**In scope (v1):**
- NIFTY 50 + NIFTY 100 universe (the 50 is a subset of the 100; one list of
  ~100 tracked, tagged by membership).
- Three indicators: Supertrend, 200-day trend, ADX (full directional system).
- Google OAuth multi-user login + per-user preferences.
- Daily EOD snapshot, date-browsable history.
- Static EOD candlestick charts with user-selected overlays.
- Per-call performance ("% since entry").
- Fundamentals (display-only) + a news link per stock.

**Out of scope (v1), all clean future additions:**
- Intraday / live data, live charts.
- Full backtesting engine.
- LLM-based analysis.
- Indicators beyond the three listed.
- Email / push alerts.
- Native mobile app.

---

## 4. Users & onboarding

- **Auth:** Supabase Auth with Google provider (switched from Firebase on
  2026-12-03 — Postgres gives structured storage for a future per-user
  portfolio-watchlist table). Supports unlimited external users for free once
  the Google OAuth consent screen is published to Production (basic
  email/profile scopes need no verification).
  - *Alternative considered:* Firebase (Auth + Firestore). Supabase chosen for
    its relational storage.
- **First-login onboarding — three popups**, saved to the user's Supabase
  (Postgres) profile row and editable later from settings:
  1. **Chart overlays** — which of {Supertrend line, 200-day trend line, ADX
     panel} to draw on charts.
  2. **Decision indicators** — which of the three drive the verdict (pick 1–3).
  3. **Combination method** — how chosen indicators combine:
     - *All agree* (unanimous) — BUY/SELL only if every chosen indicator points
       the same way; otherwise No verdict.
     - *Majority* — go with the majority of chosen indicators.
     - *Tie-break with the 3rd* — if exactly 2 are chosen and they clash,
       automatically pull in the unused 3rd indicator as the decider.

---

## 5. Indicators

All computed from `yfinance` daily OHLCV. Each emits an independent daily signal:
**bullish / bearish / neutral**.

- **Supertrend** — ATR period 10, multiplier 3. Bullish when close is above the
  Supertrend line, bearish when below.
- **200-day trend** — price vs its 200-day moving average. Directional
  (bullish above, bearish below).
- **ADX via the full Directional Movement System (+DI / −DI / ADX)** — ADX alone
  measures only strength, so we compute +DI/−DI to give it a direction:
  bullish if +DI > −DI with ADX strong (e.g. > 25), bearish if −DI > +DI with
  ADX strong, neutral if the trend is weak.

The job **always computes all three**, regardless of any single user's choices,
so the tie-break 3rd indicator is always available.

---

## 6. Verdict logic (computed in the browser, per user)

- Inputs: the user's chosen decision indicators + their combination method +
  today's per-indicator signals for the stock.
- Output: **BUY / SELL / No verdict**.
- **Stateless daily recompute.** Each day's verdict is derived fresh from that
  day's signals. There is no stored/carried-over call: if the indicators still
  say buy, the stock stays in BUY; the moment they don't, it moves to whatever
  the indicators say.
- **Derived "entry" for performance/NEW (per user).** Because verdicts are
  stateless and per-user, a stock's "entry date" into its current call is not
  stored — it is computed in the browser by scanning archived snapshots backward
  (recomputing the user's verdict each day) until the verdict last changed. This
  yields both the "% since entry" and whether the call is "NEW today" (verdict
  differs from the previous trading day). This is per-user and distinct from the
  index-membership "new to index" flag in §8.
- **Edge cases:** if a single chosen indicator is neutral, it does not force a
  direction. If the tie-break 3rd indicator is also neutral, the result is
  No verdict (nothing is forced).

---

## 7. The 5pm batch job (GitHub Actions)

Scheduled at **11:30 UTC = 5:00 pm IST** (after the 3:30 pm IST close, with
buffer). Note: GitHub cron is not second-precise and may run several minutes
late under load — acceptable for an EOD job.

Pipeline:
1. **Load constituents** — committed list file is the **source of truth**
   (see §9 mitigation). Optionally attempt a fresh fetch and fall back to the
   committed list. Diff against the previous list so index additions/removals
   are picked up and no new stock is missed.
2. **Fetch prices** — ~1 year of daily bars per ticker via `yfinance`
   (batched, with retries; partial failures tolerated).
3. **Compute all three indicator signals** for each stock.
4. **Fetch fundamentals** (P/E, market cap, 52-week range) and **a news link**
   (Google News RSS by company name). Both best-effort; missing values tolerated.
5. **Write a per-day JSON snapshot** and commit it. One failing ticker never
   fails the whole run.

---

## 8. Data & storage

- `data/snapshots/YYYY-MM-DD.json` — per day, for every stock: symbol, name,
  NIFTY 50/100 tags, open, close, all three indicator signals, fundamentals,
  news headline + link, and a "new to index" flag.
- `data/latest.json` — the newest snapshot (what the site loads by default).
- `data/charts/<symbol>.json` — EOD price series + indicator line values for
  charts, **loaded on demand** when a user opens a stock. Retained on a
  **rolling window** (e.g. last 30 days) to bound repo size; small daily
  snapshots are kept longer.
- `data/constituents.json` — committed source-of-truth list of NIFTY 50/100
  members (updated on announced rebalances).
- **Supabase (Postgres)** — small per-user data: a `profiles` row (chart
  overlays, decision indicators, combination method) and a future
  `watchlist` table (user_id → personal stocks to monitor). Stays well inside
  the free tier. Row-Level-Security policies restrict each user to rows where
  `user_id = auth.uid()`.

---

## 9. Reliability mitigations (folded into the design)

The main risk is that the free data sources are *unofficial*. Mitigations:

1. **Committed constituent list as source of truth.** NSE's CSV endpoints often
   block datacenter IPs (GitHub Actions runs on those), so we do not depend on
   fetching them live. The committed `data/constituents.json` is authoritative
   and updated when NSE announces a rebalance (rare, pre-announced). An auto-fetch
   attempt is optional and always falls back to the committed list.
2. **Swappable, retrying data layer.** `yfinance` can break when Yahoo changes
   things. The price-fetch module is isolated behind a clear interface with
   retries and graceful partial results, so an alternate free source can be
   dropped in if needed.
3. **Rolling-window chart retention.** Per-stock chart JSON is pruned to a recent
   window so the committed repo does not grow unbounded.

---

## 10. The site (GitHub Pages — static + Supabase + lightweight-charts)

- **Hosting:** static site on GitHub Pages; Supabase JS SDK loaded client-side
  (using the project URL + publishable key).
- **Flow:** Google login → first-time onboarding popups (saved to Supabase) →
  main view.
- **Main view:** a **date picker** to browse history. For the selected date, the
  browser computes the user's verdicts and renders **three full lists —
  BUY / SELL / No verdict** — covering all ~100 stocks.
- **Each stock row:** name/symbol, NIFTY 50/100 tags, **open & close**, the
  **why** (which indicators fired + fundamentals), **news link**, and
  **% change since the stock entered its current call** and a "NEW today"
  indicator for freshly-changed calls — both derived per-user by scanning
  archived snapshots as described in §6.
- **Stock detail:** TradingView `lightweight-charts` candlestick chart with the
  user's chosen overlays (Supertrend line, 200-day line, ADX panel), using EOD
  data from the per-stock chart JSON.
- **Disclaimer:** "Not financial advice" always visible.

---

## 11. Tech stack

- **Batch job:** Python 3 — `yfinance`, `pandas`, `requests`, `feedparser`.
- **Site:** HTML / CSS / vanilla JS + Supabase JS SDK + TradingView
  `lightweight-charts`.
- **Infra:** GitHub Actions (daily cron) · GitHub Pages (hosting) · Supabase
  (Auth + Postgres). All free tiers.

**Job modules (split by responsibility):** `constituents`, `data`,
`indicators` (supertrend / trend / adx), `fundamentals`, `news`, `signals`
(per-indicator classification), `snapshot`, `run` (orchestration).

**Site files:** `index.html`, `auth.js`, `onboarding.js`, `app.js` (list
rendering + verdict combination), `chart.js` (detail view), `style.css`,
`supabase-config.js`.

---

## 12. Testing

Unit tests for the parts that must be correct, network mocked:
- Each indicator calculation (known input series → known signal / flip).
- The verdict combination logic (All agree / Majority / Tie-break, including the
  neutral and 2-indicator-clash edge cases).
- The constituent-diff logic (additions/removals detected correctly).

---

## 13. Build-order recommendation (for the implementation plan)

Suggested phasing (the implementation plan will detail this):
1. Core pipeline: constituents → prices → the three indicators → snapshot JSON,
   with tests. Runnable locally.
2. GitHub Actions cron + committed snapshots.
3. Static site reading `latest.json` with a hardcoded default indicator config
   (no auth yet) — lists + charts.
4. Supabase auth + onboarding popups + per-user verdict combination.
5. History browsing + per-call performance tracking.
