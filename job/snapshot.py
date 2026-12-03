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
