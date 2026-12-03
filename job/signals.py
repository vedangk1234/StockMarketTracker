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
