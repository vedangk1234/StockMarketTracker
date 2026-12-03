import pandas as pd
import job.data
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


def test_fetch_prices_omits_frame_missing_columns():
    idx = pd.date_range("2024-01-01", periods=3, freq="D")
    bad_frame = pd.DataFrame(
        {"Open": [1, 2, 3], "High": [2, 3, 4], "Low": [0, 1, 2], "Close": [1.5, 2.5, 3.5]},
        index=idx,
    )
    result = fetch_prices(["A.NS"], retries=2, downloader=lambda s: bad_frame)
    assert result == {}


def test_default_downloader_receives_period(monkeypatch):
    recorded = {}

    def spy(symbol, period="1y"):
        recorded["period"] = period
        return _ok_frame()

    monkeypatch.setattr(job.data, "_default_downloader", spy)
    result = fetch_prices(["A.NS"], period="5y", downloader=None)
    assert "A.NS" in result
    assert recorded.get("period") == "5y"
