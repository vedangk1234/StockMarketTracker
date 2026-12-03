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
