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
