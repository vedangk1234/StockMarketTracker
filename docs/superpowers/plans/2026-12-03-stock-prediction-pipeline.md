# Stock Prediction — Data Pipeline Implementation Plan (Plan 1 of 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the free, end-of-day Python batch pipeline that analyzes NIFTY 50/100 stocks and writes the daily snapshot + per-stock chart JSON that the web app (Plan 2) consumes.

**Architecture:** A pure-Python pipeline. Each indicator is a pure function over an OHLCV DataFrame. The pipeline fetches prices, computes all three indicators' *independent* signals per stock (it does NOT decide a combined verdict — the browser does that per-user in Plan 2), attaches fundamentals + a news link, and writes versioned JSON. A GitHub Actions cron runs it daily at 11:30 UTC (5:00 pm IST) and commits the output.

**Tech Stack:** Python 3.14, pandas, yfinance, requests, feedparser, pytest. GitHub Actions for scheduling.

## Global Constraints

- Python 3.14; standard `pytest` for tests.
- All data sources must be free and need no API key: `yfinance` (prices + fundamentals), NSE (constituents, via committed file fallback), Google News RSS (news).
- The pipeline NEVER decides a combined BUY/SELL/No-verdict. It emits each indicator's signal independently (`bullish` / `bearish` / `neutral`). Verdict combination is Plan 2 (client-side).
- One failing ticker must never fail the whole run — degrade gracefully, keep going.
- The committed `data/constituents.json` is the authoritative source of truth for index membership (NSE live fetch may be blocked from CI IPs). Never make the run depend on a live NSE fetch.
- Indicator parameters (verbatim): Supertrend ATR period `10`, multiplier `3.0`; trend MA window `200`; ADX period `14`, strength threshold `25`.
- Chart JSON retained on a rolling window of the last `30` days; dated snapshots kept indefinitely.
- All JSON written UTF-8, 2-space indent, with a trailing newline.

---

## File Structure

```
requirements.txt                 # python deps
pytest.ini                       # pytest config (quiet, test path)
job/
  __init__.py
  models.py                      # dataclasses + serialization for the snapshot contract
  constituents.py                # load committed list + diff old/new membership
  indicators/
    __init__.py
    supertrend.py                # compute_supertrend(df, period, multiplier)
    trend.py                     # compute_trend(df, window)
    adx.py                       # compute_adx(df, period)
  signals.py                     # classify each indicator's latest state -> signal dict
  data.py                        # fetch_prices(symbols) with retry + graceful partial
  fundamentals.py                # fetch_fundamentals(yf_symbol)
  news.py                        # fetch_news(company_name)
  snapshot.py                    # assemble DaySnapshot + write latest/dated/chart JSON + prune
  run.py                         # orchestration entrypoint
data/
  constituents.json              # seed membership list (source of truth)
tests/
  __init__.py
  conftest.py                    # shared fixtures (synthetic OHLCV frames)
  test_models.py
  test_constituents.py
  test_supertrend.py
  test_trend.py
  test_adx.py
  test_signals.py
  test_data.py
  test_fundamentals.py
  test_news.py
  test_snapshot.py
  test_run.py
.github/workflows/daily.yml      # 11:30 UTC cron
```

### The JSON contract (what Plan 2 consumes — defined here, produced by Task 10)

`data/latest.json` and `data/snapshots/YYYY-MM-DD.json`:

```json
{
  "date": "2026-12-03",
  "generated_at": "2026-12-03T11:30:00+00:00",
  "index_changes": { "added": ["NEWSYM"], "removed": ["OLDSYM"] },
  "stocks": [
    {
      "symbol": "RELIANCE",
      "yf_symbol": "RELIANCE.NS",
      "name": "Reliance Industries Ltd",
      "in_nifty50": true,
      "in_nifty100": true,
      "new_to_index": false,
      "open": 2850.0,
      "close": 2875.5,
      "signals": {
        "supertrend": { "direction": "bullish", "flipped_today": true, "value": 2800.0 },
        "trend_200d": { "direction": "bullish", "sma": 2600.0 },
        "adx": { "direction": "bullish", "adx": 28.5, "plus_di": 30.0, "minus_di": 15.0, "strong": true }
      },
      "fundamentals": { "pe": 25.3, "market_cap": 1900000000000, "week52_high": 3000.0, "week52_low": 2200.0 },
      "news": { "headline": "…", "url": "…", "source": "…", "published": "…" }
    }
  ]
}
```

`data/charts/<SYMBOL>.json`:

```json
{
  "symbol": "RELIANCE",
  "bars": [ { "date": "2026-06-01", "open": 1.0, "high": 2.0, "low": 0.5, "close": 1.5, "volume": 1000 } ],
  "supertrend": [ { "date": "2026-06-01", "value": 1.2, "direction": "bullish" } ],
  "sma200": [ { "date": "2026-06-01", "value": 1.1 } ],
  "adx": [ { "date": "2026-06-01", "adx": 22.0, "plus_di": 20.0, "minus_di": 18.0 } ]
}
```

All signal `direction` values are one of `"bullish"`, `"bearish"`, `"neutral"`. A missing/failed field is `null`, never omitted.

---

## Task 1: Project setup + data models

**Files:**
- Create: `requirements.txt`, `pytest.ini`, `job/__init__.py`, `tests/__init__.py`, `job/models.py`
- Test: `tests/test_models.py`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `Signals` dataclass with fields `supertrend: dict | None`, `trend_200d: dict | None`, `adx: dict | None`.
  - `StockSnapshot` dataclass: `symbol: str`, `yf_symbol: str`, `name: str`, `in_nifty50: bool`, `in_nifty100: bool`, `new_to_index: bool`, `open: float | None`, `close: float | None`, `signals: Signals`, `fundamentals: dict | None`, `news: dict | None`.
  - `DaySnapshot` dataclass: `date: str`, `generated_at: str`, `index_changes: dict`, `stocks: list[StockSnapshot]`.
  - `DaySnapshot.to_dict() -> dict` producing exactly the contract above.

- [ ] **Step 1: Create `requirements.txt`**

```
yfinance==0.2.52
pandas==2.2.3
requests==2.32.3
feedparser==6.0.11
pytest==8.3.4
```

- [ ] **Step 2: Create `pytest.ini`**

```ini
[pytest]
addopts = -q
testpaths = tests
```

- [ ] **Step 3: Install deps**

Run: `python -m pip install -r requirements.txt`
Expected: ends with "Successfully installed …" (includes yfinance, pandas, feedparser, pytest).

- [ ] **Step 4: Create empty package markers**

Create `job/__init__.py` (empty) and `tests/__init__.py` (empty).

- [ ] **Step 5: Write the failing test** — `tests/test_models.py`

```python
from job.models import Signals, StockSnapshot, DaySnapshot


def test_day_snapshot_to_dict_matches_contract():
    stock = StockSnapshot(
        symbol="RELIANCE",
        yf_symbol="RELIANCE.NS",
        name="Reliance Industries Ltd",
        in_nifty50=True,
        in_nifty100=True,
        new_to_index=False,
        open=2850.0,
        close=2875.5,
        signals=Signals(
            supertrend={"direction": "bullish", "flipped_today": True, "value": 2800.0},
            trend_200d={"direction": "bullish", "sma": 2600.0},
            adx={"direction": "bullish", "adx": 28.5, "plus_di": 30.0, "minus_di": 15.0, "strong": True},
        ),
        fundamentals={"pe": 25.3, "market_cap": 1900000000000, "week52_high": 3000.0, "week52_low": 2200.0},
        news={"headline": "x", "url": "y", "source": "z", "published": "w"},
    )
    day = DaySnapshot(
        date="2026-12-03",
        generated_at="2026-12-03T11:30:00+00:00",
        index_changes={"added": [], "removed": []},
        stocks=[stock],
    )
    d = day.to_dict()
    assert d["date"] == "2026-12-03"
    assert d["stocks"][0]["symbol"] == "RELIANCE"
    assert d["stocks"][0]["signals"]["supertrend"]["flipped_today"] is True
    assert d["stocks"][0]["signals"]["adx"]["strong"] is True
    assert d["index_changes"] == {"added": [], "removed": []}


def test_missing_fields_serialize_as_null():
    stock = StockSnapshot(
        symbol="X", yf_symbol="X.NS", name="X", in_nifty50=False, in_nifty100=True,
        new_to_index=True, open=None, close=None,
        signals=Signals(supertrend=None, trend_200d=None, adx=None),
        fundamentals=None, news=None,
    )
    d = DaySnapshot(date="2026-12-03", generated_at="t", index_changes={"added": [], "removed": []}, stocks=[stock]).to_dict()
    s = d["stocks"][0]
    assert s["open"] is None
    assert s["signals"]["supertrend"] is None
    assert s["fundamentals"] is None
```

- [ ] **Step 6: Run test to verify it fails**

Run: `python -m pytest tests/test_models.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.models'`.

- [ ] **Step 7: Write minimal implementation** — `job/models.py`

```python
from dataclasses import dataclass, field


@dataclass
class Signals:
    supertrend: dict | None
    trend_200d: dict | None
    adx: dict | None

    def to_dict(self) -> dict:
        return {"supertrend": self.supertrend, "trend_200d": self.trend_200d, "adx": self.adx}


@dataclass
class StockSnapshot:
    symbol: str
    yf_symbol: str
    name: str
    in_nifty50: bool
    in_nifty100: bool
    new_to_index: bool
    open: float | None
    close: float | None
    signals: Signals
    fundamentals: dict | None
    news: dict | None

    def to_dict(self) -> dict:
        return {
            "symbol": self.symbol,
            "yf_symbol": self.yf_symbol,
            "name": self.name,
            "in_nifty50": self.in_nifty50,
            "in_nifty100": self.in_nifty100,
            "new_to_index": self.new_to_index,
            "open": self.open,
            "close": self.close,
            "signals": self.signals.to_dict(),
            "fundamentals": self.fundamentals,
            "news": self.news,
        }


@dataclass
class DaySnapshot:
    date: str
    generated_at: str
    index_changes: dict
    stocks: list = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "date": self.date,
            "generated_at": self.generated_at,
            "index_changes": self.index_changes,
            "stocks": [s.to_dict() for s in self.stocks],
        }
```

- [ ] **Step 8: Run test to verify it passes**

Run: `python -m pytest tests/test_models.py -v`
Expected: PASS (2 passed).

- [ ] **Step 9: Commit**

```bash
git add requirements.txt pytest.ini job/__init__.py tests/__init__.py job/models.py tests/test_models.py
git commit -m "feat: project setup and snapshot data models"
```

---

## Task 2: Constituents loading + diff

**Files:**
- Create: `data/constituents.json`, `job/constituents.py`
- Test: `tests/test_constituents.py`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `load_constituents(path="data/constituents.json") -> list[dict]` — each dict: `{"symbol": str, "name": str, "in_nifty50": bool, "in_nifty100": bool}`.
  - `diff_constituents(old: list[dict], new: list[dict]) -> dict` → `{"added": [symbols in new not in old], "removed": [symbols in old not in new]}`, sorted.

- [ ] **Step 1: Create seed `data/constituents.json`** (a small real subset; expand later)

```json
[
  { "symbol": "RELIANCE", "name": "Reliance Industries Ltd", "in_nifty50": true, "in_nifty100": true },
  { "symbol": "TCS", "name": "Tata Consultancy Services Ltd", "in_nifty50": true, "in_nifty100": true },
  { "symbol": "HDFCBANK", "name": "HDFC Bank Ltd", "in_nifty50": true, "in_nifty100": true },
  { "symbol": "INFY", "name": "Infosys Ltd", "in_nifty50": true, "in_nifty100": true },
  { "symbol": "DMART", "name": "Avenue Supermarts Ltd", "in_nifty50": false, "in_nifty100": true }
]
```

- [ ] **Step 2: Write the failing test** — `tests/test_constituents.py`

```python
from job.constituents import load_constituents, diff_constituents


def test_load_constituents_reads_seed():
    rows = load_constituents()
    symbols = {r["symbol"] for r in rows}
    assert "RELIANCE" in symbols
    reliance = next(r for r in rows if r["symbol"] == "RELIANCE")
    assert reliance["in_nifty50"] is True
    assert reliance["in_nifty100"] is True


def test_diff_detects_added_and_removed():
    old = [{"symbol": "A"}, {"symbol": "B"}]
    new = [{"symbol": "B"}, {"symbol": "C"}]
    result = diff_constituents(old, new)
    assert result == {"added": ["C"], "removed": ["A"]}


def test_diff_no_change():
    rows = [{"symbol": "A"}, {"symbol": "B"}]
    assert diff_constituents(rows, rows) == {"added": [], "removed": []}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `python -m pytest tests/test_constituents.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.constituents'`.

- [ ] **Step 4: Write minimal implementation** — `job/constituents.py`

```python
import json


def load_constituents(path: str = "data/constituents.json") -> list[dict]:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def diff_constituents(old: list[dict], new: list[dict]) -> dict:
    old_symbols = {r["symbol"] for r in old}
    new_symbols = {r["symbol"] for r in new}
    return {
        "added": sorted(new_symbols - old_symbols),
        "removed": sorted(old_symbols - new_symbols),
    }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `python -m pytest tests/test_constituents.py -v`
Expected: PASS (3 passed).

- [ ] **Step 6: Commit**

```bash
git add data/constituents.json job/constituents.py tests/test_constituents.py
git commit -m "feat: load and diff NIFTY constituents"
```

---

## Task 3: Supertrend indicator

**Files:**
- Create: `job/indicators/__init__.py`, `job/indicators/supertrend.py`, `tests/conftest.py`
- Test: `tests/test_supertrend.py`

**Interfaces:**
- Consumes: an OHLCV `pandas.DataFrame` with lowercase columns `open, high, low, close, volume` indexed by date.
- Produces: `compute_supertrend(df, period=10, multiplier=3.0) -> DataFrame` with columns `supertrend` (float) and `direction` (`"bullish"`/`"bearish"`), same index as `df`.

- [ ] **Step 1: Create shared fixtures** — `tests/conftest.py`

```python
import numpy as np
import pandas as pd
import pytest


def _frame(closes):
    closes = np.asarray(closes, dtype="float64")
    idx = pd.date_range("2024-01-01", periods=len(closes), freq="D")
    high = closes + 1.0
    low = closes - 1.0
    open_ = closes
    volume = np.full(len(closes), 1000.0)
    return pd.DataFrame(
        {"open": open_, "high": high, "low": low, "close": closes, "volume": volume},
        index=idx,
    )


@pytest.fixture
def rising_frame():
    return _frame(list(range(10, 90)))  # strong uptrend, 80 bars


@pytest.fixture
def falling_frame():
    return _frame(list(range(90, 10, -1)))  # strong downtrend, 80 bars


@pytest.fixture
def frame_factory():
    return _frame
```

- [ ] **Step 2: Create `job/indicators/__init__.py`** (empty).

- [ ] **Step 3: Write the failing test** — `tests/test_supertrend.py`

```python
from job.indicators.supertrend import compute_supertrend


def test_supertrend_bullish_on_uptrend(rising_frame):
    result = compute_supertrend(rising_frame)
    assert result["direction"].iloc[-1] == "bullish"
    assert result["supertrend"].iloc[-1] < rising_frame["close"].iloc[-1]


def test_supertrend_bearish_on_downtrend(falling_frame):
    result = compute_supertrend(falling_frame)
    assert result["direction"].iloc[-1] == "bearish"
    assert result["supertrend"].iloc[-1] > falling_frame["close"].iloc[-1]


def test_supertrend_detects_flip(frame_factory):
    # falls for 40 bars then rises for 40 -> must flip to bullish by the end
    closes = list(range(90, 50, -1)) + list(range(50, 90))
    result = compute_supertrend(frame_factory(closes))
    directions = list(result["direction"])
    assert "bearish" in directions and "bullish" in directions
    assert result["direction"].iloc[-1] == "bullish"


def test_supertrend_preserves_index(rising_frame):
    result = compute_supertrend(rising_frame)
    assert list(result.index) == list(rising_frame.index)
```

- [ ] **Step 4: Run test to verify it fails**

Run: `python -m pytest tests/test_supertrend.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.indicators.supertrend'`.

- [ ] **Step 5: Write minimal implementation** — `job/indicators/supertrend.py`

```python
import pandas as pd


def compute_supertrend(df: pd.DataFrame, period: int = 10, multiplier: float = 3.0) -> pd.DataFrame:
    high, low, close = df["high"], df["low"], df["close"]
    hl2 = (high + low) / 2.0
    prev_close = close.shift(1)
    true_range = pd.concat(
        [high - low, (high - prev_close).abs(), (low - prev_close).abs()], axis=1
    ).max(axis=1)
    atr = true_range.ewm(alpha=1.0 / period, adjust=False).mean()

    upper = hl2 + multiplier * atr
    lower = hl2 - multiplier * atr

    final_upper = upper.copy()
    final_lower = lower.copy()
    for i in range(1, len(df)):
        final_upper.iloc[i] = (
            min(upper.iloc[i], final_upper.iloc[i - 1])
            if close.iloc[i - 1] <= final_upper.iloc[i - 1]
            else upper.iloc[i]
        )
        final_lower.iloc[i] = (
            max(lower.iloc[i], final_lower.iloc[i - 1])
            if close.iloc[i - 1] >= final_lower.iloc[i - 1]
            else lower.iloc[i]
        )

    supertrend = pd.Series(index=df.index, dtype="float64")
    direction = pd.Series(index=df.index, dtype="object")
    supertrend.iloc[0] = final_upper.iloc[0]
    direction.iloc[0] = "bearish"
    for i in range(1, len(df)):
        prev_on_upper = supertrend.iloc[i - 1] == final_upper.iloc[i - 1]
        if prev_on_upper:
            if close.iloc[i] <= final_upper.iloc[i]:
                supertrend.iloc[i], direction.iloc[i] = final_upper.iloc[i], "bearish"
            else:
                supertrend.iloc[i], direction.iloc[i] = final_lower.iloc[i], "bullish"
        else:
            if close.iloc[i] >= final_lower.iloc[i]:
                supertrend.iloc[i], direction.iloc[i] = final_lower.iloc[i], "bullish"
            else:
                supertrend.iloc[i], direction.iloc[i] = final_upper.iloc[i], "bearish"

    return pd.DataFrame({"supertrend": supertrend, "direction": direction}, index=df.index)
```

- [ ] **Step 6: Run test to verify it passes**

Run: `python -m pytest tests/test_supertrend.py -v`
Expected: PASS (4 passed).

- [ ] **Step 7: Commit**

```bash
git add job/indicators/__init__.py job/indicators/supertrend.py tests/conftest.py tests/test_supertrend.py
git commit -m "feat: supertrend indicator"
```

---

## Task 4: 200-day trend indicator

**Files:**
- Create: `job/indicators/trend.py`
- Test: `tests/test_trend.py`

**Interfaces:**
- Consumes: OHLCV DataFrame (as Task 3).
- Produces: `compute_trend(df, window=200) -> DataFrame` with column `sma` (float; NaN until `window` bars exist), same index.

- [ ] **Step 1: Write the failing test** — `tests/test_trend.py`

```python
import pandas as pd
from job.indicators.trend import compute_trend


def test_sma_is_nan_before_window(frame_factory):
    df = frame_factory(list(range(0, 50)))
    result = compute_trend(df, window=200)
    assert result["sma"].isna().all()


def test_sma_equals_mean_of_window(frame_factory):
    df = frame_factory([10.0] * 200)
    result = compute_trend(df, window=200)
    assert result["sma"].iloc[-1] == 10.0


def test_sma_preserves_index(frame_factory):
    df = frame_factory(list(range(0, 250)))
    result = compute_trend(df, window=200)
    assert list(result.index) == list(df.index)
    assert not pd.isna(result["sma"].iloc[-1])
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_trend.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.indicators.trend'`.

- [ ] **Step 3: Write minimal implementation** — `job/indicators/trend.py`

```python
import pandas as pd


def compute_trend(df: pd.DataFrame, window: int = 200) -> pd.DataFrame:
    sma = df["close"].rolling(window=window).mean()
    return pd.DataFrame({"sma": sma}, index=df.index)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_trend.py -v`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add job/indicators/trend.py tests/test_trend.py
git commit -m "feat: 200-day trend indicator"
```

---

## Task 5: ADX directional system

**Files:**
- Create: `job/indicators/adx.py`
- Test: `tests/test_adx.py`

**Interfaces:**
- Consumes: OHLCV DataFrame (as Task 3).
- Produces: `compute_adx(df, period=14) -> DataFrame` with columns `adx`, `plus_di`, `minus_di` (floats), same index.

- [ ] **Step 1: Write the failing test** — `tests/test_adx.py`

```python
from job.indicators.adx import compute_adx


def test_plus_di_dominates_in_uptrend(rising_frame):
    result = compute_adx(rising_frame)
    assert result["plus_di"].iloc[-1] > result["minus_di"].iloc[-1]


def test_minus_di_dominates_in_downtrend(falling_frame):
    result = compute_adx(falling_frame)
    assert result["minus_di"].iloc[-1] > result["plus_di"].iloc[-1]


def test_adx_strong_in_persistent_trend(rising_frame):
    result = compute_adx(rising_frame)
    assert result["adx"].iloc[-1] > 25


def test_adx_columns_and_index(rising_frame):
    result = compute_adx(rising_frame)
    assert set(result.columns) == {"adx", "plus_di", "minus_di"}
    assert list(result.index) == list(rising_frame.index)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_adx.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.indicators.adx'`.

- [ ] **Step 3: Write minimal implementation** — `job/indicators/adx.py`

```python
import pandas as pd


def compute_adx(df: pd.DataFrame, period: int = 14) -> pd.DataFrame:
    high, low, close = df["high"], df["low"], df["close"]
    prev_close = close.shift(1)
    true_range = pd.concat(
        [high - low, (high - prev_close).abs(), (low - prev_close).abs()], axis=1
    ).max(axis=1)

    up_move = high.diff()
    down_move = -low.diff()
    plus_dm = ((up_move > down_move) & (up_move > 0)).astype("float64") * up_move
    minus_dm = ((down_move > up_move) & (down_move > 0)).astype("float64") * down_move

    alpha = 1.0 / period
    atr = true_range.ewm(alpha=alpha, adjust=False).mean()
    plus_di = 100.0 * plus_dm.ewm(alpha=alpha, adjust=False).mean() / atr
    minus_di = 100.0 * minus_dm.ewm(alpha=alpha, adjust=False).mean() / atr

    di_sum = (plus_di + minus_di).replace(0.0, pd.NA)
    dx = 100.0 * (plus_di - minus_di).abs() / di_sum
    adx = dx.ewm(alpha=alpha, adjust=False).mean()

    return pd.DataFrame({"adx": adx, "plus_di": plus_di, "minus_di": minus_di}, index=df.index)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_adx.py -v`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add job/indicators/adx.py tests/test_adx.py
git commit -m "feat: ADX directional movement system"
```

---

## Task 6: Signal classification

**Files:**
- Create: `job/signals.py`
- Test: `tests/test_signals.py`

**Interfaces:**
- Consumes: the three indicator DataFrames from Tasks 3–5 and the OHLCV `df`.
- Produces `build_signals(df, *, strength_threshold=25) -> dict` returning exactly:
  - `{"supertrend": {...} | None, "trend_200d": {...} | None, "adx": {...} | None}`
  - `supertrend`: `{"direction", "flipped_today", "value"}`
  - `trend_200d`: `{"direction", "sma"}` — `direction` is `"neutral"` and `sma` is `None` when the 200-SMA is NaN.
  - `adx`: `{"direction", "adx", "plus_di", "minus_di", "strong"}` — `direction` `"neutral"` and `strong` `False` when `adx < strength_threshold` or NaN.
  - Any indicator that raises/has too little data → that key is `None`.

- [ ] **Step 1: Write the failing test** — `tests/test_signals.py`

```python
import pandas as pd
from job.signals import build_signals


def test_signals_uptrend_all_bullish(frame_factory):
    df = frame_factory(list(range(10, 260)))  # 250 bars, strong uptrend
    sig = build_signals(df)
    assert sig["supertrend"]["direction"] == "bullish"
    assert sig["trend_200d"]["direction"] == "bullish"
    assert sig["adx"]["direction"] == "bullish"
    assert sig["adx"]["strong"] is True
    assert isinstance(sig["supertrend"]["flipped_today"], bool)


def test_trend_neutral_when_insufficient_history(frame_factory):
    df = frame_factory(list(range(10, 60)))  # 50 bars < 200
    sig = build_signals(df)
    assert sig["trend_200d"]["direction"] == "neutral"
    assert sig["trend_200d"]["sma"] is None


def test_adx_neutral_when_weak(frame_factory):
    df = frame_factory([50.0] * 250)  # flat -> weak trend
    sig = build_signals(df)
    assert sig["adx"]["direction"] == "neutral"
    assert sig["adx"]["strong"] is False


def test_flip_detected(frame_factory):
    closes = list(range(90, 50, -1)) + list(range(50, 90))
    sig = build_signals(frame_factory(closes))
    assert sig["supertrend"]["direction"] == "bullish"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_signals.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.signals'`.

- [ ] **Step 3: Write minimal implementation** — `job/signals.py`

```python
import pandas as pd

from job.indicators.supertrend import compute_supertrend
from job.indicators.trend import compute_trend
from job.indicators.adx import compute_adx


def _supertrend_signal(df) -> dict:
    st = compute_supertrend(df)
    direction = st["direction"].iloc[-1]
    flipped = len(st) >= 2 and st["direction"].iloc[-1] != st["direction"].iloc[-2]
    return {"direction": direction, "flipped_today": bool(flipped), "value": float(st["supertrend"].iloc[-1])}


def _trend_signal(df) -> dict:
    sma = compute_trend(df)["sma"].iloc[-1]
    if pd.isna(sma):
        return {"direction": "neutral", "sma": None}
    direction = "bullish" if float(df["close"].iloc[-1]) > float(sma) else "bearish"
    return {"direction": direction, "sma": float(sma)}


def _adx_signal(df, strength_threshold) -> dict:
    a = compute_adx(df)
    adx = a["adx"].iloc[-1]
    plus = a["plus_di"].iloc[-1]
    minus = a["minus_di"].iloc[-1]
    if pd.isna(adx) or float(adx) < strength_threshold:
        return {
            "direction": "neutral",
            "adx": None if pd.isna(adx) else float(adx),
            "plus_di": None if pd.isna(plus) else float(plus),
            "minus_di": None if pd.isna(minus) else float(minus),
            "strong": False,
        }
    direction = "bullish" if float(plus) > float(minus) else "bearish"
    return {"direction": direction, "adx": float(adx), "plus_di": float(plus), "minus_di": float(minus), "strong": True}


def build_signals(df: pd.DataFrame, *, strength_threshold: int = 25) -> dict:
    out = {}
    for key, fn in (
        ("supertrend", lambda: _supertrend_signal(df)),
        ("trend_200d", lambda: _trend_signal(df)),
        ("adx", lambda: _adx_signal(df, strength_threshold)),
    ):
        try:
            out[key] = fn()
        except Exception:
            out[key] = None
    return out
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_signals.py -v`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add job/signals.py tests/test_signals.py
git commit -m "feat: per-indicator signal classification"
```

---

## Task 7: Price data layer (retry + graceful partial)

**Files:**
- Create: `job/data.py`
- Test: `tests/test_data.py`

**Interfaces:**
- Consumes: `list[str]` of yfinance symbols (e.g. `["RELIANCE.NS"]`).
- Produces: `fetch_prices(symbols, *, period="1y", retries=3, downloader=None) -> dict[str, pandas.DataFrame]`.
  - `downloader` is an injectable callable `(symbol) -> DataFrame` (defaults to a yfinance-backed one) so tests never hit the network.
  - Returned frames have lowercase columns `open, high, low, close, volume`.
  - A symbol whose download raises on every retry, or returns empty, is **omitted** from the result (graceful partial) — never raises.

- [ ] **Step 1: Write the failing test** — `tests/test_data.py`

```python
import pandas as pd
from job.data import fetch_prices


def _ok_frame():
    idx = pd.date_range("2024-01-01", periods=3, freq="D")
    return pd.DataFrame(
        {"Open": [1, 2, 3], "High": [2, 3, 4], "Low": [0, 1, 2], "Close": [1.5, 2.5, 3.5], "Volume": [10, 20, 30]},
        index=idx,
    )


def test_fetch_prices_normalizes_columns():
    result = fetch_prices(["A.NS"], downloader=lambda s: _ok_frame())
    assert "A.NS" in result
    assert list(result["A.NS"].columns) == ["open", "high", "low", "close", "volume"]


def test_fetch_prices_omits_failed_symbol():
    def flaky(symbol):
        if symbol == "BAD.NS":
            raise RuntimeError("network")
        return _ok_frame()

    result = fetch_prices(["GOOD.NS", "BAD.NS"], retries=2, downloader=flaky)
    assert "GOOD.NS" in result
    assert "BAD.NS" not in result


def test_fetch_prices_omits_empty_frame():
    result = fetch_prices(["EMPTY.NS"], downloader=lambda s: pd.DataFrame())
    assert result == {}


def test_fetch_prices_retries_then_succeeds():
    calls = {"n": 0}

    def eventually(symbol):
        calls["n"] += 1
        if calls["n"] < 2:
            raise RuntimeError("temporary")
        return _ok_frame()

    result = fetch_prices(["X.NS"], retries=3, downloader=eventually)
    assert "X.NS" in result
    assert calls["n"] == 2
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_data.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.data'`.

- [ ] **Step 3: Write minimal implementation** — `job/data.py`

```python
import pandas as pd


def _default_downloader(symbol: str) -> pd.DataFrame:
    import yfinance as yf

    return yf.download(symbol, period="1y", interval="1d", auto_adjust=False, progress=False)


def _normalize(frame: pd.DataFrame) -> pd.DataFrame:
    if isinstance(frame.columns, pd.MultiIndex):
        frame = frame.copy()
        frame.columns = [c[0] for c in frame.columns]
    frame = frame.rename(columns={c: c.lower() for c in frame.columns})
    return frame[["open", "high", "low", "close", "volume"]]


def fetch_prices(symbols, *, period: str = "1y", retries: int = 3, downloader=None) -> dict:
    download = downloader or _default_downloader
    out = {}
    for symbol in symbols:
        for attempt in range(retries):
            try:
                frame = download(symbol)
            except Exception:
                continue
            if frame is None or frame.empty:
                break
            out[symbol] = _normalize(frame)
            break
    return out
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_data.py -v`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add job/data.py tests/test_data.py
git commit -m "feat: price data layer with retries and graceful partial"
```

---

## Task 8: Fundamentals (best-effort)

**Files:**
- Create: `job/fundamentals.py`
- Test: `tests/test_fundamentals.py`

**Interfaces:**
- Consumes: a yfinance symbol + an injectable `info_provider(symbol) -> dict`.
- Produces: `fetch_fundamentals(yf_symbol, *, info_provider=None) -> dict | None` → `{"pe", "market_cap", "week52_high", "week52_low"}` with `None` for any missing key; returns `None` entirely if the provider raises.

- [ ] **Step 1: Write the failing test** — `tests/test_fundamentals.py`

```python
from job.fundamentals import fetch_fundamentals


def test_maps_known_fields():
    info = {"trailingPE": 25.3, "marketCap": 1900000000000, "fiftyTwoWeekHigh": 3000.0, "fiftyTwoWeekLow": 2200.0}
    result = fetch_fundamentals("RELIANCE.NS", info_provider=lambda s: info)
    assert result == {"pe": 25.3, "market_cap": 1900000000000, "week52_high": 3000.0, "week52_low": 2200.0}


def test_missing_fields_become_none():
    result = fetch_fundamentals("X.NS", info_provider=lambda s: {})
    assert result == {"pe": None, "market_cap": None, "week52_high": None, "week52_low": None}


def test_provider_error_returns_none():
    def boom(symbol):
        raise RuntimeError("no info")

    assert fetch_fundamentals("X.NS", info_provider=boom) is None
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_fundamentals.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.fundamentals'`.

- [ ] **Step 3: Write minimal implementation** — `job/fundamentals.py`

```python
def _default_info_provider(symbol: str) -> dict:
    import yfinance as yf

    return yf.Ticker(symbol).info


def fetch_fundamentals(yf_symbol: str, *, info_provider=None) -> dict | None:
    provider = info_provider or _default_info_provider
    try:
        info = provider(yf_symbol)
    except Exception:
        return None
    return {
        "pe": info.get("trailingPE"),
        "market_cap": info.get("marketCap"),
        "week52_high": info.get("fiftyTwoWeekHigh"),
        "week52_low": info.get("fiftyTwoWeekLow"),
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_fundamentals.py -v`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add job/fundamentals.py tests/test_fundamentals.py
git commit -m "feat: best-effort fundamentals"
```

---

## Task 9: News link (Google News RSS)

**Files:**
- Create: `job/news.py`
- Test: `tests/test_news.py`

**Interfaces:**
- Consumes: a company name + an injectable `rss_parser(url) -> feedparser-like object` (object with `.entries`, each having `.title`, `.link`, and optionally `.source.title`, `.published`).
- Produces: `fetch_news(company_name, *, rss_parser=None) -> dict | None` → `{"headline", "url", "source", "published"}` from the first entry, or `None` if there are no entries or the parser raises. The query URL is `https://news.google.com/rss/search?q=<quoted company>&hl=en-IN&gl=IN&ceid=IN:en`.

- [ ] **Step 1: Write the failing test** — `tests/test_news.py`

```python
from types import SimpleNamespace
from job.news import fetch_news


def _feed(entries):
    return SimpleNamespace(entries=entries)


def test_returns_first_entry():
    entry = SimpleNamespace(
        title="Reliance hits record", link="https://news/x",
        source=SimpleNamespace(title="ET"), published="2026-12-03",
    )
    result = fetch_news("Reliance Industries Ltd", rss_parser=lambda url: _feed([entry]))
    assert result == {"headline": "Reliance hits record", "url": "https://news/x", "source": "ET", "published": "2026-12-03"}


def test_no_entries_returns_none():
    assert fetch_news("X", rss_parser=lambda url: _feed([])) is None


def test_parser_error_returns_none():
    def boom(url):
        raise RuntimeError("rss down")

    assert fetch_news("X", rss_parser=boom) is None


def test_query_is_url_encoded():
    captured = {}

    def capture(url):
        captured["url"] = url
        return _feed([])

    fetch_news("Tata Consultancy Services Ltd", rss_parser=capture)
    assert "Tata%20Consultancy" in captured["url"] or "Tata+Consultancy" in captured["url"]
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_news.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.news'`.

- [ ] **Step 3: Write minimal implementation** — `job/news.py`

```python
from urllib.parse import quote


def _default_rss_parser(url: str):
    import feedparser

    return feedparser.parse(url)


def fetch_news(company_name: str, *, rss_parser=None) -> dict | None:
    parser = rss_parser or _default_rss_parser
    url = f"https://news.google.com/rss/search?q={quote(company_name)}&hl=en-IN&gl=IN&ceid=IN:en"
    try:
        feed = parser(url)
    except Exception:
        return None
    entries = getattr(feed, "entries", [])
    if not entries:
        return None
    entry = entries[0]
    source = getattr(getattr(entry, "source", None), "title", None)
    return {
        "headline": getattr(entry, "title", None),
        "url": getattr(entry, "link", None),
        "source": source,
        "published": getattr(entry, "published", None),
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_news.py -v`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add job/news.py tests/test_news.py
git commit -m "feat: google news rss link fetch"
```

---

## Task 10: Snapshot assembly + write + chart JSON + prune

**Files:**
- Create: `job/snapshot.py`
- Test: `tests/test_snapshot.py`

**Interfaces:**
- Consumes: `models` (Task 1), an OHLCV df per symbol, and signal dicts (Task 6).
- Produces:
  - `build_chart_json(symbol, df) -> dict` → the `data/charts/<SYMBOL>.json` contract (bars + supertrend + sma200 + adx arrays, each dated).
  - `write_snapshot(day: DaySnapshot, charts: dict[str, dict], *, out_dir="data", keep_chart_days=30) -> None` →
    writes `data/latest.json`, `data/snapshots/<date>.json`, `data/charts/<SYMBOL>.json`, and prunes chart files for symbols not written in the last `keep_chart_days` snapshots.
  - All JSON: UTF-8, `indent=2`, trailing newline.

- [ ] **Step 1: Write the failing test** — `tests/test_snapshot.py`

```python
import json
from job.models import Signals, StockSnapshot, DaySnapshot
from job.snapshot import build_chart_json, write_snapshot


def test_build_chart_json_shape(frame_factory):
    df = frame_factory(list(range(10, 260)))
    chart = build_chart_json("RELIANCE", df)
    assert chart["symbol"] == "RELIANCE"
    assert len(chart["bars"]) == len(df)
    assert set(chart["bars"][0].keys()) == {"date", "open", "high", "low", "close", "volume"}
    assert chart["supertrend"][0]["direction"] in {"bullish", "bearish"}
    assert "value" in chart["sma200"][0]
    assert set(chart["adx"][0].keys()) == {"date", "adx", "plus_di", "minus_di"}


def test_write_snapshot_creates_files(tmp_path, frame_factory):
    stock = StockSnapshot(
        symbol="RELIANCE", yf_symbol="RELIANCE.NS", name="Reliance", in_nifty50=True,
        in_nifty100=True, new_to_index=False, open=1.0, close=2.0,
        signals=Signals(supertrend={"direction": "bullish", "flipped_today": False, "value": 1.5},
                        trend_200d={"direction": "bullish", "sma": 1.4}, adx=None),
        fundamentals=None, news=None,
    )
    day = DaySnapshot(date="2026-12-03", generated_at="t", index_changes={"added": [], "removed": []}, stocks=[stock])
    charts = {"RELIANCE": build_chart_json("RELIANCE", frame_factory(list(range(10, 60))))}
    write_snapshot(day, charts, out_dir=str(tmp_path))

    latest = json.loads((tmp_path / "latest.json").read_text(encoding="utf-8"))
    dated = json.loads((tmp_path / "snapshots" / "2026-12-03.json").read_text(encoding="utf-8"))
    chart = json.loads((tmp_path / "charts" / "RELIANCE.json").read_text(encoding="utf-8"))
    assert latest["stocks"][0]["symbol"] == "RELIANCE"
    assert dated == latest
    assert chart["symbol"] == "RELIANCE"
    assert (tmp_path / "latest.json").read_text(encoding="utf-8").endswith("\n")


def test_prune_removes_stale_chart_files(tmp_path, frame_factory):
    charts_dir = tmp_path / "charts"
    charts_dir.mkdir(parents=True)
    (charts_dir / "STALE.json").write_text("{}", encoding="utf-8")

    stock = StockSnapshot(
        symbol="FRESH", yf_symbol="FRESH.NS", name="Fresh", in_nifty50=True, in_nifty100=True,
        new_to_index=False, open=1.0, close=2.0,
        signals=Signals(supertrend=None, trend_200d=None, adx=None), fundamentals=None, news=None,
    )
    day = DaySnapshot(date="2026-12-03", generated_at="t", index_changes={"added": [], "removed": []}, stocks=[stock])
    charts = {"FRESH": build_chart_json("FRESH", frame_factory(list(range(10, 60))))}
    write_snapshot(day, charts, out_dir=str(tmp_path), keep_chart_days=30)

    assert (charts_dir / "FRESH.json").exists()
    assert not (charts_dir / "STALE.json").exists()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_snapshot.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.snapshot'`.

- [ ] **Step 3: Write minimal implementation** — `job/snapshot.py`

```python
import json
import os
import glob

import pandas as pd

from job.indicators.supertrend import compute_supertrend
from job.indicators.trend import compute_trend
from job.indicators.adx import compute_adx


def _d(value):
    return None if pd.isna(value) else float(value)


def build_chart_json(symbol: str, df: pd.DataFrame) -> dict:
    st = compute_supertrend(df)
    sma = compute_trend(df)["sma"]
    adx = compute_adx(df)
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    bars = [
        {"date": dates[i], "open": _d(df["open"].iloc[i]), "high": _d(df["high"].iloc[i]),
         "low": _d(df["low"].iloc[i]), "close": _d(df["close"].iloc[i]), "volume": _d(df["volume"].iloc[i])}
        for i in range(len(df))
    ]
    supertrend = [{"date": dates[i], "value": _d(st["supertrend"].iloc[i]), "direction": st["direction"].iloc[i]}
                  for i in range(len(df))]
    sma200 = [{"date": dates[i], "value": _d(sma.iloc[i])} for i in range(len(df))]
    adx_rows = [{"date": dates[i], "adx": _d(adx["adx"].iloc[i]), "plus_di": _d(adx["plus_di"].iloc[i]),
                 "minus_di": _d(adx["minus_di"].iloc[i])} for i in range(len(df))]
    return {"symbol": symbol, "bars": bars, "supertrend": supertrend, "sma200": sma200, "adx": adx_rows}


def _write_json(path: str, data) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
        fh.write("\n")


def write_snapshot(day, charts: dict, *, out_dir: str = "data", keep_chart_days: int = 30) -> None:
    payload = day.to_dict()
    _write_json(os.path.join(out_dir, "latest.json"), payload)
    _write_json(os.path.join(out_dir, "snapshots", f"{day.date}.json"), payload)

    charts_dir = os.path.join(out_dir, "charts")
    for symbol, chart in charts.items():
        _write_json(os.path.join(charts_dir, f"{symbol}.json"), chart)

    # Prune chart files for symbols not present in the recent snapshots.
    snap_files = sorted(glob.glob(os.path.join(out_dir, "snapshots", "*.json")))[-keep_chart_days:]
    recent_symbols = set()
    for sf in snap_files:
        with open(sf, encoding="utf-8") as fh:
            recent_symbols.update(s["symbol"] for s in json.load(fh)["stocks"])
    for cf in glob.glob(os.path.join(charts_dir, "*.json")):
        if os.path.splitext(os.path.basename(cf))[0] not in recent_symbols:
            os.remove(cf)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_snapshot.py -v`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add job/snapshot.py tests/test_snapshot.py
git commit -m "feat: snapshot + chart json writing with rolling prune"
```

---

## Task 11: Orchestration (`run.py`)

**Files:**
- Create: `job/run.py`
- Test: `tests/test_run.py`

**Interfaces:**
- Consumes: all prior modules.
- Produces: `run(*, out_dir="data", constituents_path="data/constituents.json", price_fetcher=None, fundamentals_fn=None, news_fn=None, today=None) -> DaySnapshot`.
  - Loads constituents, builds `yf_symbol = f"{symbol}.NS"`, fetches prices (injectable), builds signals, attaches fundamentals + news (injectable), assembles `DaySnapshot`, writes it, returns it.
  - `index_changes` is computed by diffing the loaded constituents against the previous `latest.json`'s stock symbols (empty added/removed if no previous file).
  - `new_to_index` is `True` for symbols in `index_changes["added"]`.
  - A symbol with no fetched price is still included with `open/close=None` and all signals `None` (never dropped).

- [ ] **Step 1: Write the failing test** — `tests/test_run.py`

```python
import json
from job.run import run


def test_run_produces_snapshot_and_files(tmp_path, frame_factory):
    cfile = tmp_path / "constituents.json"
    cfile.write_text(json.dumps([
        {"symbol": "RELIANCE", "name": "Reliance", "in_nifty50": True, "in_nifty100": True},
        {"symbol": "TCS", "name": "TCS", "in_nifty50": True, "in_nifty100": True},
    ]), encoding="utf-8")

    prices = {"RELIANCE.NS": frame_factory(list(range(10, 260)))}  # TCS intentionally missing

    day = run(
        out_dir=str(tmp_path),
        constituents_path=str(cfile),
        price_fetcher=lambda symbols: prices,
        fundamentals_fn=lambda yf: {"pe": 10.0, "market_cap": 1, "week52_high": 2, "week52_low": 1},
        news_fn=lambda name: {"headline": "h", "url": "u", "source": "s", "published": "p"},
        today="2026-12-03",
    )

    assert day.date == "2026-12-03"
    by_symbol = {s.symbol: s for s in day.stocks}
    assert by_symbol["RELIANCE"].signals.supertrend["direction"] == "bullish"
    assert by_symbol["TCS"].open is None          # missing price -> included, null
    assert by_symbol["TCS"].signals.supertrend is None
    assert (tmp_path / "latest.json").exists()
    assert (tmp_path / "charts" / "RELIANCE.json").exists()


def test_run_marks_new_to_index(tmp_path, frame_factory):
    (tmp_path / "latest.json").write_text(json.dumps(
        {"date": "2026-12-02", "generated_at": "t", "index_changes": {"added": [], "removed": []},
         "stocks": [{"symbol": "RELIANCE"}]}), encoding="utf-8")
    cfile = tmp_path / "constituents.json"
    cfile.write_text(json.dumps([
        {"symbol": "RELIANCE", "name": "Reliance", "in_nifty50": True, "in_nifty100": True},
        {"symbol": "NEWCO", "name": "NewCo", "in_nifty50": False, "in_nifty100": True},
    ]), encoding="utf-8")

    day = run(
        out_dir=str(tmp_path), constituents_path=str(cfile),
        price_fetcher=lambda symbols: {}, fundamentals_fn=lambda yf: None,
        news_fn=lambda name: None, today="2026-12-03",
    )
    assert day.index_changes == {"added": ["NEWCO"], "removed": []}
    by_symbol = {s.symbol: s for s in day.stocks}
    assert by_symbol["NEWCO"].new_to_index is True
    assert by_symbol["RELIANCE"].new_to_index is False
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_run.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'job.run'`.

- [ ] **Step 3: Write minimal implementation** — `job/run.py`

```python
import json
import os
from datetime import datetime, timezone

from job.constituents import load_constituents
from job.data import fetch_prices
from job.fundamentals import fetch_fundamentals
from job.news import fetch_news
from job.signals import build_signals
from job.models import Signals, StockSnapshot, DaySnapshot
from job.snapshot import build_chart_json, write_snapshot


def _previous_symbols(out_dir: str) -> list:
    path = os.path.join(out_dir, "latest.json")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as fh:
        return [s["symbol"] for s in json.load(fh).get("stocks", [])]


def run(*, out_dir="data", constituents_path="data/constituents.json",
        price_fetcher=None, fundamentals_fn=None, news_fn=None, today=None) -> DaySnapshot:
    price_fetcher = price_fetcher or (lambda symbols: fetch_prices(symbols))
    fundamentals_fn = fundamentals_fn or (lambda yf: fetch_fundamentals(yf))
    news_fn = news_fn or (lambda name: fetch_news(name))
    today = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    rows = load_constituents(constituents_path)
    prev = set(_previous_symbols(out_dir))
    current = {r["symbol"] for r in rows}
    index_changes = {"added": sorted(current - prev), "removed": sorted(prev - current)} if prev else {"added": [], "removed": []}
    added = set(index_changes["added"])

    yf_symbols = [f"{r['symbol']}.NS" for r in rows]
    prices = price_fetcher(yf_symbols)

    stocks, charts = [], {}
    for r in rows:
        symbol = r["symbol"]
        yf_symbol = f"{symbol}.NS"
        df = prices.get(yf_symbol)
        if df is not None and not df.empty:
            signals = build_signals(df)
            open_ = float(df["open"].iloc[-1])
            close_ = float(df["close"].iloc[-1])
            charts[symbol] = build_chart_json(symbol, df)
        else:
            signals = {"supertrend": None, "trend_200d": None, "adx": None}
            open_ = close_ = None
        stocks.append(StockSnapshot(
            symbol=symbol, yf_symbol=yf_symbol, name=r["name"],
            in_nifty50=r["in_nifty50"], in_nifty100=r["in_nifty100"],
            new_to_index=symbol in added, open=open_, close=close_,
            signals=Signals(**signals),
            fundamentals=fundamentals_fn(yf_symbol) if df is not None else None,
            news=news_fn(r["name"]) if df is not None else None,
        ))

    day = DaySnapshot(
        date=today, generated_at=datetime.now(timezone.utc).isoformat(),
        index_changes=index_changes, stocks=stocks,
    )
    write_snapshot(day, charts, out_dir=out_dir)
    return day
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_run.py -v`
Expected: PASS (2 passed).

- [ ] **Step 5: Run the full suite**

Run: `python -m pytest -q`
Expected: PASS (all tests green).

- [ ] **Step 6: Commit**

```bash
git add job/run.py tests/test_run.py
git commit -m "feat: pipeline orchestration"
```

---

## Task 12: GitHub Actions daily cron

**Files:**
- Create: `.github/workflows/daily.yml`

**Interfaces:**
- Consumes: `python -m job.run` as a module entrypoint (add the `__main__` guard below).
- Produces: a workflow that runs daily at 11:30 UTC, executes the pipeline, and commits the updated `data/` back to the repo.

- [ ] **Step 1: Add a module entrypoint to `job/run.py`**

Append to the end of `job/run.py`:

```python
if __name__ == "__main__":
    day = run()
    print(f"Wrote snapshot for {day.date}: {len(day.stocks)} stocks, "
          f"changes={day.index_changes}")
```

- [ ] **Step 2: Verify the entrypoint runs locally against the seed list**

Run: `python -m job.run`
Expected: prints `Wrote snapshot for <date>: N stocks, changes=...` and creates `data/latest.json`. (Needs network for yfinance; if offline it still writes a snapshot with null prices — that is acceptable and proves the wiring.)

- [ ] **Step 3: Create `.github/workflows/daily.yml`**

```yaml
name: Daily EOD analysis

on:
  schedule:
    - cron: "30 11 * * 1-5"   # 11:30 UTC = 17:00 IST, Mon-Fri
  workflow_dispatch:           # allow manual runs

permissions:
  contents: write

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"

      - name: Install dependencies
        run: python -m pip install -r requirements.txt

      - name: Run tests
        run: python -m pytest -q

      - name: Run pipeline
        run: python -m job.run

      - name: Commit snapshot
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add data/
          git diff --cached --quiet || git commit -m "data: EOD snapshot $(date -u +%Y-%m-%d)"
          git push
```

- [ ] **Step 4: Validate the workflow YAML parses**

Run: `python -c "import yaml, sys; yaml.safe_load(open('.github/workflows/daily.yml')); print('yaml ok')"`
Expected: prints `yaml ok`. (If PyYAML is missing: `python -m pip install pyyaml` first.)

- [ ] **Step 5: Commit**

```bash
git add job/run.py .github/workflows/daily.yml
git commit -m "ci: daily 5pm IST pipeline workflow"
```

---

## Self-Review (completed by plan author)

**Spec coverage:**
- §2 precompute-signals/combine-in-browser → Tasks 3–6 emit independent signals; no combined verdict anywhere. ✓
- §4 Firebase auth + onboarding + combination → **Plan 2** (web app), out of scope here by design. ✓
- §5 three indicators (Supertrend/200-day/full ADX) → Tasks 3, 4, 5. ✓
- §6 stateless signals (no carried call) → the pipeline stores only per-day signals; no call state. ✓
- §7 5pm job: constituents diff, prices, signals, fundamentals, news, commit, graceful partial → Tasks 2, 7, 6, 8, 9, 11, 12. ✓
- §8 data model: `snapshots/`, `latest.json`, `charts/<symbol>.json`, `constituents.json` → Tasks 1, 2, 10. Firestore is Plan 2. ✓
- §9 mitigations: committed constituents source-of-truth (Task 2, no live-fetch dependency), swappable/retrying data layer (Task 7 injectable `downloader` + retries), rolling-window chart prune (Task 10 `keep_chart_days`). ✓
- §11 stack/modules → file structure matches. ✓
- §12 tests for each indicator, signal classification, constituent diff → Tasks 2–6, plus data/news/fundamentals/snapshot/run. ✓ (Verdict-combination tests are Plan 2, client-side.)

**Placeholder scan:** No TBD/TODO; every code and test step shows complete code. ✓

**Type consistency:** `build_signals` returns the dict consumed by `Signals(**signals)` in Task 11; signal sub-dict shapes match the Task 1 contract and the Task 10 chart writer; `fetch_prices`/`fundamentals_fn`/`news_fn` signatures match their injection points in `run()`. ✓

**Not covered here (intentionally — Plan 2):** Firebase auth, onboarding popups, client-side verdict combination (All agree / Majority / Tie-break), list/history/chart UI, per-user "% since entry" derivation, the "not financial advice" disclaimer. These consume the JSON contract defined above.
