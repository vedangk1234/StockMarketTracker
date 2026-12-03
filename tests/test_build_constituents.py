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
