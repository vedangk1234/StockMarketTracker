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
    try:
        with open(path, encoding="utf-8") as fh:
            return [s["symbol"] for s in json.load(fh).get("stocks", [])]
    except Exception:
        return []


def run(*, out_dir="data", constituents_path="data/constituents.json",
        price_fetcher=None, fundamentals_fn=None, news_fn=None, today=None) -> DaySnapshot:
    price_fetcher = price_fetcher or (lambda symbols: fetch_prices(symbols))
    fundamentals_fn = fundamentals_fn or (lambda yf: fetch_fundamentals(yf))
    news_fn = news_fn or (lambda name: fetch_news(name))
    today = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    rows = load_constituents(constituents_path)
    prev_path = os.path.join(out_dir, "latest.json")
    has_prev = os.path.exists(prev_path)
    prev = set(_previous_symbols(out_dir))
    current = {r["symbol"] for r in rows}
    if has_prev:
        index_changes = {"added": sorted(current - prev), "removed": sorted(prev - current)}
    else:
        index_changes = {"added": [], "removed": []}
    added = set(index_changes["added"])

    yf_symbols = [f"{r['symbol']}.NS" for r in rows]
    prices = price_fetcher(yf_symbols)

    stocks, charts = [], {}
    for r in rows:
        symbol = r["symbol"]
        yf_symbol = f"{symbol}.NS"
        df = prices.get(yf_symbol)
        has_prices = df is not None and not df.empty
        if has_prices:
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
            fundamentals=fundamentals_fn(yf_symbol) if has_prices else None,
            news=news_fn(r["name"]) if has_prices else None,
        ))

    day = DaySnapshot(
        date=today, generated_at=datetime.now(timezone.utc).isoformat(),
        index_changes=index_changes, stocks=stocks,
    )
    write_snapshot(day, charts, out_dir=out_dir)
    return day


if __name__ == "__main__":
    day = run()
    print(f"Wrote snapshot for {day.date}: {len(day.stocks)} stocks, "
          f"changes={day.index_changes}")
