import json
import pandas as pd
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


def test_empty_price_frame_skips_fundamentals_and_news(tmp_path):
    cfile = tmp_path / "constituents.json"
    cfile.write_text(json.dumps([
        {"symbol": "X", "name": "XCo", "in_nifty50": True, "in_nifty100": True},
    ]), encoding="utf-8")

    fundamentals_calls = []
    news_calls = []

    def fundamentals_fn(yf):
        fundamentals_calls.append(yf)
        return {"pe": 10.0, "market_cap": 1, "week52_high": 2, "week52_low": 1}

    def news_fn(name):
        news_calls.append(name)
        return {"headline": "h", "url": "u", "source": "s", "published": "p"}

    day = run(
        out_dir=str(tmp_path),
        constituents_path=str(cfile),
        price_fetcher=lambda symbols: {"X.NS": pd.DataFrame()},
        fundamentals_fn=fundamentals_fn,
        news_fn=news_fn,
        today="2026-12-03",
    )

    by_symbol = {s.symbol: s for s in day.stocks}
    stock = by_symbol["X"]
    assert stock.open is None
    assert stock.signals.supertrend is None
    assert stock.fundamentals is None
    assert stock.news is None
    assert fundamentals_calls == []
    assert news_calls == []


def test_index_changes_diffs_against_empty_previous_stocks(tmp_path):
    (tmp_path / "latest.json").write_text(json.dumps(
        {"date": "2026-12-02", "generated_at": "t", "index_changes": {"added": [], "removed": []},
         "stocks": []}), encoding="utf-8")
    cfile = tmp_path / "constituents.json"
    cfile.write_text(json.dumps([
        {"symbol": "RELIANCE", "name": "Reliance", "in_nifty50": True, "in_nifty100": True},
        {"symbol": "TCS", "name": "TCS", "in_nifty50": True, "in_nifty100": True},
    ]), encoding="utf-8")

    day = run(
        out_dir=str(tmp_path), constituents_path=str(cfile),
        price_fetcher=lambda symbols: {}, fundamentals_fn=lambda yf: None,
        news_fn=lambda name: None, today="2026-12-03",
    )
    assert day.index_changes["added"] == sorted(["RELIANCE", "TCS"])
    assert day.index_changes["removed"] == []


def test_corrupt_previous_latest_does_not_crash(tmp_path):
    (tmp_path / "latest.json").write_text("{ not json", encoding="utf-8")
    cfile = tmp_path / "constituents.json"
    cfile.write_text(json.dumps([
        {"symbol": "RELIANCE", "name": "Reliance", "in_nifty50": True, "in_nifty100": True},
    ]), encoding="utf-8")

    day = run(
        out_dir=str(tmp_path), constituents_path=str(cfile),
        price_fetcher=lambda symbols: {}, fundamentals_fn=lambda yf: None,
        news_fn=lambda name: None, today="2026-12-03",
    )
    assert day is not None
    assert day.date == "2026-12-03"
