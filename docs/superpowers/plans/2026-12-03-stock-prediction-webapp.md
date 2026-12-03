# Stock Prediction — Web App Implementation Plan (Plan 2 of 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the public web app (Neon Tape v2 look) that lets any Google user log in, pick their indicators, and see personalized BUY / SELL / No-verdict lists — with charts, history, and performance — all computed in the browser from the engine's JSON.

**Architecture:** A static site on GitHub Pages. The verdict is NOT precomputed server-side — the browser combines each user's chosen indicators from the per-indicator signals in `data/latest.json`. All correctness-critical logic lives in **pure, dependency-free ES modules** unit-tested with Node's built-in `node --test`; a thin glue layer wires Supabase (auth + per-user prefs), DOM rendering, and TradingView `lightweight-charts`. A Pages-deploy workflow stages `site/` + `data/` into one published directory.

**Tech Stack:** Vanilla JS (ES modules), Supabase JS v2 (via esm.sh CDN), TradingView lightweight-charts (via CDN), Node 20 `node:test` for unit tests, Python 3 for the one data-prep script. GitHub Pages + Actions.

## Global Constraints

- The pipeline/engine NEVER decides a combined verdict; the **browser** combines per user. Each indicator signal is `bullish` / `bearish` / `neutral`, or the whole indicator is `null` when it couldn't compute. Treat `null` as `neutral` for voting.
- Three indicators only, keyed exactly: `supertrend`, `trend_200d`, `adx`.
- Three combine methods, keyed exactly: `all` (unanimous), `majority`, `tiebreak` (on a nonzero bull/bear tie, consult the unused indicator(s); all-neutral is never a tie).
- Verdict values are exactly the strings `"BUY"`, `"SELL"`, `"NO_VERDICT"`.
- Universe: NIFTY 50 + 100 (one ~100-row list, tagged). Scope does NOT include 500.
- Supabase: project URL `https://bfsxrkttjgncfcudbyfi.supabase.co`, publishable key `sb_publishable_u3IAmTLDzBci5KGOi9sDeg_RrGC08kl` (safe to commit — browser-safe; security is enforced by RLS). The secret key is NEVER used in the site.
- Data is fetched by the browser via **relative** URLs (`./data/latest.json`, `./data/snapshots/<date>.json`, `./data/charts/<SYMBOL>.json`) so it works under the Pages subpath `/StockMarketTracker/`.
- Disclaimer "Not financial advice" is always visible.
- Visual design = port from `design-mockups/03-neontape-refined.html` (Neon Tape v2): warm cream `#faf1d9`, ink `#141210`, buy `#14b268`, sell `#ff5338`, hold `#ffc531`, cobalt pop `#2f6bff`; fonts Archivo (900 display) + Hanken Grotesk (body) + DM Mono (numbers); sharp cards, 3px ink borders, hard coloured shadow boxes, full-colour section bands, ticker.
- New-user defaults: chart overlays = all three; decision indicators = all three; combine method = `all`.
- All JS files are ES modules (`import`/`export`) so the same module runs in Node tests and the browser.

---

## File Structure

```
scripts/build_constituents.py        # one-off: 2 NSE CSVs -> data/constituents.json (Python, pytest)
tests/test_build_constituents.py

supabase/schema.sql                   # profiles table + RLS + signup trigger (apply in Supabase SQL editor)

site/
  index.html                          # Neon Tape v2 shell; container elements the JS fills
  css/style.css                       # ported Neon Tape v2 styles
  js/
    config.js                         # SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY constants
    verdict.js                        # PURE: combineVerdict(signals, decisionIndicators, method)
    verdict.test.js                   # node --test
    analysis.js                       # PURE: bucketStocks(), computeCallInfo()
    analysis.test.js                  # node --test
    supabaseClient.js                 # creates the browser Supabase client from CDN
    auth.js                           # google sign-in/out, session, loadProfile/saveProfile
    onboarding.js                     # 3 first-login popups -> saveProfile
    data.js                           # fetch latest/day/charts JSON + list dates
    chart.js                          # lightweight-charts detail with user overlays
    app.js                            # orchestrator: session -> load -> render -> detail

.github/workflows/pages.yml           # deploy site/ + data/ to GitHub Pages
```

### Pure-module interfaces (the contract later tasks depend on)

- `verdict.js` → `combineVerdict(signals, decisionIndicators, method) -> "BUY"|"SELL"|"NO_VERDICT"`
  - `signals`: the stock's `signals` object (`{supertrend, trend_200d, adx}`, each an object with `.direction` or `null`).
  - `decisionIndicators`: array, subset of `["supertrend","trend_200d","adx"]`, length 1–3.
  - `method`: `"all" | "majority" | "tiebreak"`.
- `analysis.js`:
  - `bucketStocks(daySnapshot, settings) -> {BUY: Stock[], SELL: Stock[], NO_VERDICT: Stock[]}` where `settings = {decisionIndicators, method}`.
  - `computeCallInfo(historyAsc, symbol, settings) -> {verdict, entryDate: string|null, pctSinceEntry: number|null, isNewToday: boolean}` where `historyAsc` is day snapshots oldest→newest.

---

## Task 1: Real constituents from the NSE CSVs

**Files:**
- Create: `scripts/build_constituents.py`
- Test: `tests/test_build_constituents.py`
- Modify (output, not committed by test): `data/constituents.json`

**Interfaces:**
- Consumes: the two repo-root CSVs with header `Company Name,Industry,Symbol,Series,ISIN Code`.
- Produces: `build_constituents(nifty50_csv, nifty100_csv) -> list[dict]`, each `{"symbol","name","in_nifty50","in_nifty100"}`; every NIFTY-50 symbol has `in_nifty100=True` too (50 ⊂ 100). Also a `main()` that writes `data/constituents.json` (UTF-8, indent 2, trailing newline).

- [ ] **Step 1: Write the failing test** — `tests/test_build_constituents.py`

```python
import csv
from pathlib import Path
from scripts.build_constituents import build_constituents


def _write_csv(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["Company Name", "Industry", "Symbol", "Series", "ISIN Code"])
        for name, sym in rows:
            w.writerow([name, "Ind", sym, "EQ", "INE000"])


def test_merges_50_and_100_with_flags(tmp_path):
    c50 = tmp_path / "n50.csv"
    c100 = tmp_path / "n100.csv"
    _write_csv(c50, [("Reliance Industries Ltd.", "RELIANCE"), ("Infosys Ltd.", "INFY")])
    _write_csv(c100, [("Reliance Industries Ltd.", "RELIANCE"), ("Infosys Ltd.", "INFY"),
                      ("Avenue Supermarts Ltd.", "DMART")])
    rows = build_constituents(str(c50), str(c100))
    by = {r["symbol"]: r for r in rows}
    assert by["RELIANCE"]["in_nifty50"] is True and by["RELIANCE"]["in_nifty100"] is True
    assert by["DMART"]["in_nifty50"] is False and by["DMART"]["in_nifty100"] is True
    assert by["INFY"]["name"] == "Infosys Ltd."
    assert len(rows) == 3  # union, no duplicates


def test_every_nifty50_is_in_nifty100(tmp_path):
    c50 = tmp_path / "n50.csv"
    c100 = tmp_path / "n100.csv"
    _write_csv(c50, [("A Ltd.", "AAA")])
    _write_csv(c100, [("B Ltd.", "BBB")])  # AAA missing from 100 on purpose
    rows = build_constituents(str(c50), str(c100))
    by = {r["symbol"]: r for r in rows}
    assert by["AAA"]["in_nifty50"] is True
    assert by["AAA"]["in_nifty100"] is True  # forced true even if absent from the 100 csv
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_build_constituents.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'scripts.build_constituents'` (create empty `scripts/__init__.py` if import resolution needs it; prefer adding `scripts/__init__.py`).

- [ ] **Step 3: Write minimal implementation** — `scripts/build_constituents.py` (and create empty `scripts/__init__.py`)

```python
import csv
import json
import os


def _read(path):
    with open(path, encoding="utf-8-sig") as fh:
        return {row["Symbol"].strip(): row["Company Name"].strip()
                for row in csv.DictReader(fh) if row.get("Symbol")}


def build_constituents(nifty50_csv: str, nifty100_csv: str) -> list[dict]:
    fifty = _read(nifty50_csv)
    hundred = _read(nifty100_csv)
    symbols = {}
    for sym, name in {**hundred, **fifty}.items():
        symbols[sym] = name
    rows = []
    for sym in sorted(symbols):
        in50 = sym in fifty
        rows.append({
            "symbol": sym,
            "name": symbols[sym],
            "in_nifty50": in50,
            "in_nifty100": True if in50 else (sym in hundred),
        })
    return rows


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    rows = build_constituents(
        os.path.join(root, "ind_nifty50list.csv"),
        os.path.join(root, "ind_nifty100list.csv"),
    )
    out = os.path.join(root, "data", "constituents.json")
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, indent=2)
        fh.write("\n")
    print(f"Wrote {len(rows)} constituents to {out}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_build_constituents.py -v`
Expected: PASS (2 passed).

- [ ] **Step 5: Generate the real file and confirm**

Run: `python -m scripts.build_constituents`
Expected: prints `Wrote 100 constituents to .../data/constituents.json`. Then run `python -c "import json;d=json.load(open('data/constituents.json'));print(len(d), sum(r['in_nifty50'] for r in d))"` → expect `100 50`.

- [ ] **Step 6: Commit**

```bash
git add scripts/__init__.py scripts/build_constituents.py tests/test_build_constituents.py data/constituents.json
git commit -m "feat: build real NIFTY 50/100 constituents from NSE csvs"
```

---

## Task 2: Supabase schema + Row-Level Security

**Files:**
- Create: `supabase/schema.sql`

**Interfaces:**
- Produces a `profiles` table keyed by `id uuid references auth.users`, columns `chart_overlays text[]`, `decision_indicators text[]`, `combine_method text`, `onboarded boolean`. RLS so a user reads/writes only their own row. A trigger inserts a default profile row on signup.

- [ ] **Step 1: Write the schema** — `supabase/schema.sql`

```sql
-- Per-user preferences. One row per auth user.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  chart_overlays text[] not null default array['supertrend','trend_200d','adx'],
  decision_indicators text[] not null default array['supertrend','trend_200d','adx'],
  combine_method text not null default 'all'
    check (combine_method in ('all','majority','tiebreak')),
  onboarded boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "own profile read"  on public.profiles for select using (auth.uid() = id);
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id);

-- Auto-create a default profile row when a new auth user signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Future: personal watchlist (not used in v1 UI, table ready for later).
create table if not exists public.watchlist (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null,
  created_at timestamptz not null default now(),
  unique (user_id, symbol)
);
alter table public.watchlist enable row level security;
create policy "own watchlist" on public.watchlist for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

- [ ] **Step 2: Apply it (manual, one-time)**

In the Supabase dashboard → SQL Editor → paste the file contents → Run. Verify in Table Editor that `profiles` and `watchlist` exist and RLS is enabled (shield icon). This is infrastructure; there is no unit test.

- [ ] **Step 3: Commit**

```bash
git add supabase/schema.sql
git commit -m "feat: supabase profiles + watchlist schema with RLS"
```

---

## Task 3: Pure verdict-combination logic (TDD)

**Files:**
- Create: `site/js/verdict.js`, `site/js/verdict.test.js`

**Interfaces:**
- Produces `combineVerdict(signals, decisionIndicators, method) -> "BUY"|"SELL"|"NO_VERDICT"` (see Global Constraints for method semantics; `null` indicator or `null` direction counts as `neutral`).

- [ ] **Step 1: Write the failing test** — `site/js/verdict.test.js`

```js
import test from "node:test";
import assert from "node:assert/strict";
import { combineVerdict } from "./verdict.js";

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test site/js/verdict.test.js`
Expected: FAIL — cannot find `combineVerdict` / module `./verdict.js`.

- [ ] **Step 3: Write minimal implementation** — `site/js/verdict.js`

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test site/js/verdict.test.js`
Expected: PASS (all tests pass).

- [ ] **Step 5: Commit**

```bash
git add site/js/verdict.js site/js/verdict.test.js
git commit -m "feat: pure client-side verdict combination logic"
```

---

## Task 4: Pure bucketing + performance logic (TDD)

**Files:**
- Create: `site/js/analysis.js`, `site/js/analysis.test.js`

**Interfaces:**
- Consumes: `combineVerdict` from Task 3; day snapshots shaped like the engine's `latest.json` (`{date, stocks:[{symbol, close, signals, ...}]}`).
- Produces:
  - `bucketStocks(daySnapshot, settings) -> {BUY, SELL, NO_VERDICT}` (arrays of the stock objects).
  - `computeCallInfo(historyAsc, symbol, settings) -> {verdict, entryDate, pctSinceEntry, isNewToday}`.
    - `historyAsc`: array of day snapshots oldest→newest; the LAST element is "today".
    - `entryDate`: the date the stock's verdict last changed to its current value (scanning back while verdict is unchanged); `null` if today has no BUY/SELL (i.e. NO_VERDICT) or the stock isn't found.
    - `pctSinceEntry`: `(todayClose - entryClose)/entryClose*100`, rounded to 2dp; `null` if not applicable or entry close missing/zero.
    - `isNewToday`: true if today's verdict differs from the previous day's verdict for that stock (or there is no previous day).

- [ ] **Step 1: Write the failing test** — `site/js/analysis.test.js`

```js
import test from "node:test";
import assert from "node:assert/strict";
import { bucketStocks, computeCallInfo } from "./analysis.js";

const stock = (symbol, close, st) => ({
  symbol, close,
  signals: { supertrend: { direction: st }, trend_200d: { direction: st }, adx: { direction: st } },
});
const day = (date, stocks) => ({ date, stocks });
const SET = { decisionIndicators: ["supertrend", "trend_200d", "adx"], method: "all" };

test("bucketStocks splits by combined verdict", () => {
  const d = day("2026-12-03", [stock("A", 100, "bullish"), stock("B", 50, "bearish"),
    stock("C", 10, "neutral")]);
  const out = bucketStocks(d, SET);
  assert.deepEqual(out.BUY.map((s) => s.symbol), ["A"]);
  assert.deepEqual(out.SELL.map((s) => s.symbol), ["B"]);
  assert.deepEqual(out.NO_VERDICT.map((s) => s.symbol), ["C"]);
});

test("computeCallInfo finds entry date and % since entry", () => {
  const hist = [
    day("2026-12-01", [stock("A", 90, "bearish")]),  // was SELL
    day("2026-12-02", [stock("A", 100, "bullish")]), // turned BUY here (entry)
    day("2026-12-03", [stock("A", 110, "bullish")]), // still BUY today
  ];
  const info = computeCallInfo(hist, "A", SET);
  assert.equal(info.verdict, "BUY");
  assert.equal(info.entryDate, "2026-12-02");
  assert.equal(info.pctSinceEntry, 10);   // (110-100)/100*100
  assert.equal(info.isNewToday, false);   // same as 12-02
});

test("computeCallInfo flags a call that turned today", () => {
  const hist = [
    day("2026-12-02", [stock("A", 100, "bearish")]),
    day("2026-12-03", [stock("A", 105, "bullish")]),
  ];
  const info = computeCallInfo(hist, "A", SET);
  assert.equal(info.verdict, "BUY");
  assert.equal(info.entryDate, "2026-12-03");
  assert.equal(info.pctSinceEntry, 0);
  assert.equal(info.isNewToday, true);
});

test("computeCallInfo returns nulls for NO_VERDICT today", () => {
  const hist = [day("2026-12-03", [stock("A", 100, "neutral")])];
  const info = computeCallInfo(hist, "A", SET);
  assert.equal(info.verdict, "NO_VERDICT");
  assert.equal(info.entryDate, null);
  assert.equal(info.pctSinceEntry, null);
  assert.equal(info.isNewToday, true); // no previous day
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test site/js/analysis.test.js`
Expected: FAIL — module/exports not found.

- [ ] **Step 3: Write minimal implementation** — `site/js/analysis.js`

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test site/js/analysis.test.js`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add site/js/analysis.js site/js/analysis.test.js
git commit -m "feat: pure bucketing + per-call performance logic"
```

---

## Task 5: Config, Supabase client, and auth glue

**Files:**
- Create: `site/js/config.js`, `site/js/supabaseClient.js`, `site/js/auth.js`

**Interfaces:**
- Consumes: Supabase JS v2 from CDN.
- Produces:
  - `config.js` → `export const SUPABASE_URL`, `export const SUPABASE_PUBLISHABLE_KEY`.
  - `supabaseClient.js` → `export const supabase` (a created client).
  - `auth.js` → `signInWithGoogle()`, `signOut()`, `getSession()`, `onAuth(cb)`, `loadProfile(userId)`, `saveProfile(userId, prefs)`.

- [ ] **Step 1: Write `site/js/config.js`**

```js
export const SUPABASE_URL = "https://bfsxrkttjgncfcudbyfi.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_u3IAmTLDzBci5KGOi9sDeg_RrGC08kl";
```

- [ ] **Step 2: Write `site/js/supabaseClient.js`**

```js
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./config.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
```

- [ ] **Step 3: Write `site/js/auth.js`**

```js
import { supabase } from "./supabaseClient.js";

export async function signInWithGoogle() {
  await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.href.split("#")[0] },
  });
}

export async function signOut() {
  await supabase.auth.signOut();
}

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function onAuth(cb) {
  supabase.auth.onAuthStateChange((_event, session) => cb(session));
}

export async function loadProfile(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("chart_overlays, decision_indicators, combine_method, onboarded")
    .eq("id", userId)
    .single();
  if (error) return null;
  return data;
}

export async function saveProfile(userId, prefs) {
  const { error } = await supabase
    .from("profiles")
    .update({ ...prefs, updated_at: new Date().toISOString() })
    .eq("id", userId);
  return !error;
}
```

- [ ] **Step 4: Verify (browser smoke test)**

Serve locally: `python -m http.server 8080 --directory site` then open `http://localhost:8080/`. (Index wiring comes in Task 8; for now add a temporary `<script type="module">import {supabase} from "./js/supabaseClient.js"; console.log("supabase ok", !!supabase);</script>` to a scratch `site/index.html`, load it, and confirm the console prints `supabase ok true` with no CDN/CORS errors.) Remove the scratch after confirming.
Expected: console shows `supabase ok true`.

- [ ] **Step 5: Commit**

```bash
git add site/js/config.js site/js/supabaseClient.js site/js/auth.js
git commit -m "feat: supabase client + google auth + profile load/save"
```

---

## Task 6: First-login onboarding (3 popups)

**Files:**
- Create: `site/js/onboarding.js`

**Interfaces:**
- Consumes: `saveProfile` (Task 5); a profile object with `onboarded`.
- Produces: `runOnboarding(userId, profile) -> Promise<prefs>` — if `profile.onboarded` is true, resolves immediately with the existing prefs; otherwise shows three sequential modal popups (chart overlays → decision indicators → combine method), writes the chosen prefs plus `onboarded:true` via `saveProfile`, and resolves with them. Also `openSettings(userId, profile)` to re-open the same flow from a settings button.

- [ ] **Step 1: Write `site/js/onboarding.js`**

```js
import { saveProfile } from "./auth.js";

const INDICATORS = [
  ["supertrend", "Supertrend"],
  ["trend_200d", "200-day trend"],
  ["adx", "ADX"],
];
const METHODS = [
  ["all", "All must agree"],
  ["majority", "Majority"],
  ["tiebreak", "Tie-break with the 3rd"],
];

function modal(innerHTML) {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "modal-backdrop";
    back.innerHTML = `<div class="modal">${innerHTML}</div>`;
    document.body.appendChild(back);
    back.addEventListener("click", (e) => {
      const act = e.target.getAttribute("data-done");
      if (act === null) return;
      const checked = [...back.querySelectorAll("input:checked")].map((i) => i.value);
      const radio = back.querySelector("input[type=radio]:checked");
      document.body.removeChild(back);
      resolve({ checked, radio: radio ? radio.value : null });
    });
  });
}

function checkboxList(name, items, preselect) {
  return items.map(([val, label]) =>
    `<label class="opt"><input type="checkbox" name="${name}" value="${val}"
       ${preselect.includes(val) ? "checked" : ""}> ${label}</label>`).join("");
}
function radioList(name, items, selected) {
  return items.map(([val, label]) =>
    `<label class="opt"><input type="radio" name="${name}" value="${val}"
       ${val === selected ? "checked" : ""}> ${label}</label>`).join("");
}

async function flow(current) {
  const p1 = await modal(
    `<h2>Which indicators to show on the chart?</h2>
     ${checkboxList("ov", INDICATORS, current.chart_overlays)}
     <button data-done="1">Next</button>`);
  const p2 = await modal(
    `<h2>Which indicators decide your BUY / SELL?</h2>
     ${checkboxList("di", INDICATORS, current.decision_indicators)}
     <button data-done="1">Next</button>`);
  const p3 = await modal(
    `<h2>How should they combine?</h2>
     ${radioList("cm", METHODS, current.combine_method)}
     <button data-done="1">Done</button>`);
  return {
    chart_overlays: p1.checked.length ? p1.checked : current.chart_overlays,
    decision_indicators: p2.checked.length ? p2.checked : current.decision_indicators,
    combine_method: p3.radio || current.combine_method,
  };
}

const DEFAULTS = {
  chart_overlays: ["supertrend", "trend_200d", "adx"],
  decision_indicators: ["supertrend", "trend_200d", "adx"],
  combine_method: "all",
};

export async function runOnboarding(userId, profile) {
  const current = profile || DEFAULTS;
  if (profile && profile.onboarded) return current;
  const prefs = await flow(current);
  await saveProfile(userId, { ...prefs, onboarded: true });
  return prefs;
}

export async function openSettings(userId, profile) {
  const prefs = await flow(profile || DEFAULTS);
  await saveProfile(userId, { ...prefs, onboarded: true });
  return prefs;
}
```

- [ ] **Step 2: Verify (browser smoke test)**

Temporarily call `runOnboarding("test", null)` from the console on the local site; confirm three popups appear in order, selections are read, and it resolves with the chosen `{chart_overlays, decision_indicators, combine_method}`. (Styling for `.modal-backdrop`/`.modal`/`.opt` is added in Task 8.)
Expected: three popups, resolved object logged.

- [ ] **Step 3: Commit**

```bash
git add site/js/onboarding.js
git commit -m "feat: first-login onboarding popups"
```

---

## Task 7: Data loader

**Files:**
- Create: `site/js/data.js`

**Interfaces:**
- Produces:
  - `fetchLatest() -> Promise<day>` (`./data/latest.json`)
  - `fetchDay(date) -> Promise<day>` (`./data/snapshots/<date>.json`)
  - `fetchChart(symbol) -> Promise<chart|null>` (`./data/charts/<SYMBOL>.json`; null on 404)
  - `listRecentDays(latestDate, n=20) -> string[]` — the data loader only knows the latest date; it returns the latest date plus any dates present in an optional `./data/index.json`. For v1, `fetchHistoryAsc(dates)` fetches each `fetchDay` and returns them sorted ascending, skipping any that 404.

- [ ] **Step 1: Write `site/js/data.js`**

```js
async function getJSON(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  return res.json();
}

export async function fetchLatest() {
  return getJSON("./data/latest.json");
}
export async function fetchDay(date) {
  return getJSON(`./data/snapshots/${date}.json`);
}
export async function fetchChart(symbol) {
  return getJSON(`./data/charts/${symbol}.json`);
}

// Fetch the given dates (array of YYYY-MM-DD), skip 404s, return oldest->newest.
export async function fetchHistoryAsc(dates) {
  const days = await Promise.all(dates.map((d) => fetchDay(d)));
  return days.filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
}
```

- [ ] **Step 2: Verify (browser smoke test)**

With the local server running and `data/latest.json` present, in the console: `import("./js/data.js").then(m=>m.fetchLatest()).then(d=>console.log(d.date, d.stocks.length))`.
Expected: logs the snapshot date and stock count, no fetch errors.

- [ ] **Step 3: Commit**

```bash
git add site/js/data.js
git commit -m "feat: browser data loader for snapshots and charts"
```

---

## Task 8: UI shell + list rendering (Neon Tape v2)

**Files:**
- Create: `site/index.html`, `site/css/style.css`, `site/js/app.js`

**Interfaces:**
- Consumes: Tasks 3–7 (`bucketStocks`, `computeCallInfo`, auth, onboarding, data).
- Produces: a working page — login button → (onboarding on first login) → three bucket sections (BUY / SELL / No verdict) rendered from `latest.json` with each stock's symbol/name, NIFTY tags, open & close, the "why" (which indicators fired + fundamentals), news link, NEW-today badge, and % since entry; a date picker; a settings button; the disclaimer. Clicking a stock opens its chart (Task 9 provides `openChart`).

- [ ] **Step 1: Write `site/css/style.css`**

Port the Neon Tape v2 styles: open `design-mockups/03-neontape-refined.html`, copy the entire contents of its `<style>...</style>` block into `site/css/style.css` (without the `<style>` tags). Then append the modal + state styles below:

```css
/* onboarding modal */
.modal-backdrop{position:fixed;inset:0;background:rgba(20,18,16,.55);display:grid;place-items:center;z-index:50}
.modal{background:var(--card);border:3px solid var(--ink);box-shadow:8px 8px 0 var(--ink);padding:22px;max-width:420px;width:90%}
.modal h2{font-family:"Archivo";font-weight:900;font-size:20px;margin:0 0 14px}
.opt{display:flex;gap:9px;align-items:center;font-size:15px;padding:7px 0;cursor:pointer}
.modal button{margin-top:16px;font-family:"Archivo";font-weight:800;border:3px solid var(--ink);background:var(--hold);padding:8px 16px;box-shadow:3px 3px 0 var(--ink);cursor:pointer}
.topbtn{font-family:"DM Mono";font-size:12.5px;border:3px solid var(--ink);background:var(--card);padding:6px 12px;box-shadow:3px 3px 0 var(--ink);cursor:pointer}
.muted{color:var(--sub)} .center{text-align:center;padding:40px}
```

(Reuse the mockup's CSS variables — `--ink`, `--card`, `--hold`, `--buy`, `--sell`, `--sub`, etc. — they come over with the copied block.)

- [ ] **Step 2: Write `site/index.html`**

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neon Tape — NIFTY EOD Signals</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800;900&family=Hanken+Grotesk:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="./css/style.css">
</head>
<body>
<div class="shell">
  <div class="topbar">
    <div class="logo"><span class="dot"></span>NEON&nbsp;TAPE<em>&nbsp;/EOD</em></div>
    <div id="authArea"></div>
  </div>
  <div class="dates" id="dateStrip"></div>
  <div id="content" class="center muted">Loading…</div>
  <div class="foot">NOT INVESTMENT ADVICE · EOD DATA · SUPERTREND(10,3) · 200-DMA · ADX(14)</div>
</div>
<script type="module" src="./js/app.js"></script>
</body>
</html>
```

- [ ] **Step 3: Write `site/js/app.js`**

```js
import { getSession, onAuth, signInWithGoogle, signOut, loadProfile } from "./auth.js";
import { runOnboarding, openSettings } from "./onboarding.js";
import { fetchLatest, fetchHistoryAsc } from "./data.js";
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
    // history for % since entry: last ~20 snapshot dates we can discover.
    // v1: try the last 20 calendar-ish dates ending today by walking snapshots we have.
    state.historyAsc = await fetchHistoryAsc(recentDateGuesses(state.latest.date, 25));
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

async function init() {
  state.session = await getSession();
  if (state.session) {
    const profile = await loadProfile(state.session.user.id);
    state.prefs = await runOnboarding(state.session.user.id, profile);
  }
  renderAuth();
  await loadData();
  render();
  onAuth(async (session) => {
    state.session = session;
    if (session) {
      const profile = await loadProfile(session.user.id);
      state.prefs = await runOnboarding(session.user.id, profile);
    } else {
      state.prefs = DEFAULTS;
    }
    renderAuth();
    render();
  });
}

init();
```

- [ ] **Step 4: Verify (browser smoke test)**

Run `python -m scripts.build_constituents` first if not done, ensure `data/latest.json` exists (from Plan 1; if empty, run `python -m job.run`). Serve: `python -m http.server 8080 --directory .` and open `http://localhost:8080/site/`. Confirm: page loads in Neon Tape style; the three bands render; cards show open/close/why/news; signing in with Google triggers the popups on first login; no console errors (chart click will no-op until Task 9).
Expected: styled page with populated BUY/SELL/No-verdict bands from real data.

- [ ] **Step 5: Commit**

```bash
git add site/index.html site/css/style.css site/js/app.js
git commit -m "feat: neon tape v2 UI shell + list rendering"
```

---

## Task 9: Chart detail with user overlays

**Files:**
- Create: `site/js/chart.js`

**Interfaces:**
- Consumes: `fetchChart` (Task 7); TradingView `lightweight-charts` from CDN; `chart_overlays` array.
- Produces: `openChart(symbol, overlays)` — opens a modal with a candlestick chart of the stock's EOD bars, overlaying the chosen indicator series (Supertrend line, 200-day line as line series; ADX shown as a small note of the latest value since it's a separate scale). Closes on backdrop click.

- [ ] **Step 1: Write `site/js/chart.js`**

```js
import { fetchChart } from "./data.js";

const LWC = "https://unpkg.com/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js";

let lwcPromise = null;
function loadLWC() {
  if (lwcPromise) return lwcPromise;
  lwcPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = LWC; s.onload = () => resolve(window.LightweightCharts); s.onerror = reject;
    document.head.appendChild(s);
  });
  return lwcPromise;
}

export async function openChart(symbol, overlays) {
  const data = await fetchChart(symbol);
  const back = document.createElement("div");
  back.className = "modal-backdrop";
  back.innerHTML = `<div class="modal" style="max-width:720px">
    <h2>${symbol}</h2>
    <div id="chartBox" style="height:360px"></div>
    <div class="muted" id="chartNote" style="font-family:'DM Mono';font-size:11px;margin-top:8px"></div>
    <button data-done="1">Close</button></div>`;
  document.body.appendChild(back);
  back.addEventListener("click", (e) => {
    if (e.target.getAttribute("data-done") !== null || e.target === back) document.body.removeChild(back);
  });
  if (!data) { back.querySelector("#chartBox").innerHTML = "<div class='muted'>No chart data.</div>"; return; }

  const LWClib = await loadLWC();
  const chart = LWClib.createChart(back.querySelector("#chartBox"), {
    height: 360, layout: { background: { color: "#fffdf6" }, textColor: "#141210" },
    grid: { horzLines: { color: "#eee4cc" }, vertLines: { color: "#eee4cc" } },
  });
  const candles = chart.addCandlestickSeries({
    upColor: "#14b268", downColor: "#ff5338", wickUpColor: "#14b268", wickDownColor: "#ff5338", borderVisible: false });
  candles.setData(data.bars.map((b) => ({ time: b.date, open: b.open, high: b.high, low: b.low, close: b.close })));

  if (overlays.includes("supertrend")) {
    const st = chart.addLineSeries({ color: "#2f6bff", lineWidth: 2 });
    st.setData(data.supertrend.filter((p) => p.value != null).map((p) => ({ time: p.date, value: p.value })));
  }
  if (overlays.includes("trend_200d")) {
    const sma = chart.addLineSeries({ color: "#c7901d", lineWidth: 2 });
    sma.setData(data.sma200.filter((p) => p.value != null).map((p) => ({ time: p.date, value: p.value })));
  }
  if (overlays.includes("adx")) {
    const last = [...data.adx].reverse().find((p) => p.adx != null);
    back.querySelector("#chartNote").textContent =
      last ? `ADX ${Math.round(last.adx)} (+DI ${Math.round(last.plus_di)} / −DI ${Math.round(last.minus_di)})` : "";
  }
  chart.timeScale().fitContent();
}
```

- [ ] **Step 2: Verify (browser smoke test)**

On the local site, click a stock card. Confirm a modal opens with a candlestick chart; Supertrend (blue) and 200-day (gold) lines appear when those overlays are selected; the ADX note shows the latest value; closing works.
Expected: interactive EOD candlestick chart with the selected overlays.

- [ ] **Step 3: Commit**

```bash
git add site/js/chart.js
git commit -m "feat: lightweight-charts detail view with user overlays"
```

---

## Task 10: GitHub Pages deploy (site/ + data/)

**Files:**
- Create: `.github/workflows/pages.yml`

**Interfaces:**
- Produces a workflow that, on push to `master` (and manual dispatch), stages `site/` as the publish root and copies `data/` into it, then deploys to GitHub Pages.

- [ ] **Step 1: Write `.github/workflows/pages.yml`**

```yaml
name: Deploy site to Pages

on:
  push:
    branches: [master]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - name: Stage publish dir (site + data)
        run: |
          mkdir -p _site
          cp -r site/* _site/
          mkdir -p _site/data
          cp -r data/* _site/data/ 2>/dev/null || true
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: _site
      - id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 2: Enable Pages (manual, one-time)**

In the GitHub repo → Settings → Pages → Build and deployment → Source: **GitHub Actions**. (No branch selection needed with the Actions source.) Then push to `master` (or run the workflow manually). After it completes, the site is at `https://vedangk1234.github.io/StockMarketTracker/`.

- [ ] **Step 3: Verify**

Open the Pages URL. Confirm the site loads, the bands populate from `./data/latest.json`, Google sign-in works end-to-end (you must add the Pages origin to the Google OAuth client's **Authorized JavaScript origins** and the Supabase **Site URL / redirect** allow-list — see Post-Deploy below), and charts render.
Expected: the live public site works.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/pages.yml
git commit -m "ci: deploy site + data to github pages"
```

---

## Post-Deploy wiring (manual, once the Pages URL exists)

Not code — do these in the dashboards once the site is live at `https://vedangk1234.github.io/StockMarketTracker/`:
1. **Google Cloud Console → Credentials → your OAuth client → Authorized JavaScript origins:** add `https://vedangk1234.github.io`. (Redirect URI stays the Supabase callback already set.)
2. **Supabase → Authentication → URL Configuration:** set **Site URL** to the Pages URL and add it to **Redirect URLs**.
3. **Google OAuth consent screen → Branding:** now that a homepage + privacy URL exist, fill **Homepage** = Pages URL and **Privacy policy** = `https://vedangk1234.github.io/StockMarketTracker/privacy.html` (add a short `site/privacy.html` if you want this), then **Publish to Production** to lift the 100-user cap.

---

## Self-Review (completed by plan author)

**Spec coverage:**
- §2 precompute/combine-in-browser → Tasks 3–4 combine client-side from per-indicator signals. ✓
- §4 Supabase Auth + 3 onboarding popups + saved prefs → Tasks 2, 5, 6. ✓
- §5 three indicators, exact keys → Tasks 3, 8, 9. ✓
- §6 verdict logic (all/majority/tiebreak, neutral, null) → Task 3 with full tests. ✓
- §6 stateless daily recompute + per-user "% since entry" / "NEW today" by scanning snapshots → Task 4 `computeCallInfo`, used in Task 8. ✓
- §8 data model consumed via relative fetch; Supabase holds only prefs (+ future watchlist) → Tasks 2, 7. ✓
- §10 site: date display, three full lists, open/close, why+fundamentals+news, NEW badge, chart detail, disclaimer → Task 8, 9. ✓
- §11 stack (vanilla JS + Supabase + lightweight-charts; files incl. `supabase-config.js` equivalent `config.js`) → Tasks 5–10. ✓
- Real NIFTY 50/100 list from the CSVs → Task 1. ✓
- Neon Tape v2 look → Task 8 ports the mockup CSS. ✓

**Placeholder scan:** No TBD/TODO; every code step has complete code. Browser-glue tasks (5–9) carry explicit smoke-test verification because DOM/network/OAuth can't be unit-tested in Node; the correctness-critical pure logic (Tasks 1, 3, 4) is full TDD. ✓

**Type consistency:** `combineVerdict(signals, decisionIndicators, method)` is called with those exact arg names/shapes in `analysis.js` and `app.js`; `computeCallInfo` returns `{verdict, entryDate, pctSinceEntry, isNewToday}` consumed in `app.js`; profile fields `chart_overlays`/`decision_indicators`/`combine_method`/`onboarded` match between `schema.sql`, `auth.js`, `onboarding.js`, and `app.js`. ✓

**Known limitation (acceptable for v1):** history for "% since entry" is discovered by guessing recent dates and dropping 404s (Task 8 `recentDateGuesses` + Task 7 `fetchHistoryAsc`); once more than ~25 days of history accrues or a `data/index.json` of dates is added, swap to that. Noted, not blocking.
