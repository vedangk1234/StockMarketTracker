# Design — "Today's Fresh Calls Only"

**Date:** 2026-12-04
**Status:** Approved

## Problem

The BUY / SELL lists currently show every stock whose *current* combined verdict is
BUY or SELL — i.e. stocks that have been bullish for weeks sit on the BUY list
indefinitely. The user wants the lists to show **only calls that fired today**: a
stock appears on BUY only if the verdict became BUY *today* and was not BUY on the
previous trading day.

## Decision (from brainstorming)

- **Trigger rule = Rule 1 ("my verdict flipped today"):** a stock is a fresh BUY iff
  the user's *combined* verdict (their chosen indicators + method) is `BUY` on the
  latest bar and was **not** `BUY` on the prior bar. Symmetrically for SELL. This
  respects each user's settings and recomputes when they change indicators/method.
- **The rest are hidden:** the page shows exactly two lists — fresh BUY and fresh
  SELL. The old `NO_VERDICT` dump is removed. Quiet days legitimately show
  "No new calls today."
- **No performance tracking in this view:** since a call only appears on the day it
  fires and then disappears, the "% since entry" line and the "NEW" badge are
  redundant and are removed.

## Key mechanism — history-independent

We do **not** rely on day-over-day snapshot diffs (which would need accrued history).
The engine already fetches a 2-year price series per stock, so it computes each
indicator's state on **both the latest bar and the prior bar**. The browser computes
the verdict twice — from today's directions and from the prior bar's directions — and
keeps only the stocks where it changed. Works on day one.

## Changes

### 1. Engine — `job/signals.py`
Each indicator signal dict gains **`prev_direction`**, the indicator's direction on the
second-to-last bar:
- **supertrend:** `st["direction"].iloc[-2]` (mirrors existing `flipped_today`).
- **trend_200d:** `close[-2] > sma[-2]` → `bullish` / `bearish`; `neutral` if `sma[-2]`
  is NaN/unavailable.
- **adx:** recompute strength + direction at bar `-2`; `neutral` if ADX < threshold or
  NaN.
- **Short-history guard:** if fewer than 2 usable bars, `prev_direction` = current
  `direction` so nothing is falsely flagged as a flip.

No change to `job/models.py` — `Signals` stores free-form dicts, so the new key flows
through `to_dict()` into `latest.json`/snapshots. Chart JSON is unchanged.

### 2. Client — `site/js/verdict.js`
Generalize verdict computation to read an arbitrary direction key:
- `combineVerdict(signals, chosen, method)` — unchanged public behavior; reads
  `direction`.
- Internally delegate to `combineVerdictBy(signals, chosen, method, key)` where `key`
  is `"direction"` or `"prev_direction"`. A missing `prev_direction` counts as
  `neutral` (same null-handling as today).

### 3. Client — `site/js/analysis.js`
`bucketStocks(daySnapshot, settings)` now returns **`{ BUY: [], SELL: [] }`** where:
- `BUY`  = stocks with `verdictToday === "BUY"  && verdictPrev !== "BUY"`.
- `SELL` = stocks with `verdictToday === "SELL" && verdictPrev !== "SELL"`.
`computeCallInfo` is no longer used by the list view and may be left in place (dead for
now) or trimmed; the list no longer renders entry/performance.

### 4. Client — `site/js/app.js`
Render two bands: **"BUY · fired today"** and **"SELL · fired today."** Each shows an
empty state ("No new BUY calls today.") when its list is empty. Remove the "% since
entry" line and the "NEW" badge from the card. Card otherwise unchanged
(symbol/name/tags, open/close/change, the why/signals, fundamentals, news, chart on
click).

### 5. Tests + data
- `tests/test_signals.py`: assert `prev_direction` present and correct for a
  constructed flip (e.g. a series where Supertrend flips on the last bar).
- `site/js/verdict.test.js`: cover `prev_direction` path.
- `site/js/analysis.test.js`: `bucketStocks` returns only fresh flips; fixtures gain
  `prev_direction`.
- Re-run `python -m job.run` so `latest.json` carries `prev_direction`, commit the new
  data, push → Pages redeploy.

## Out of scope
Exit signals (stocks dropping out of BUY/SELL), a "currently held" section, and
multi-day performance tracking. Universe stays NIFTY 100.
