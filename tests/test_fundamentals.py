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
