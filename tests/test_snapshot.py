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
