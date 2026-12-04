import pandas as pd

from job.indicators.supertrend import compute_supertrend
from job.indicators.trend import compute_trend
from job.indicators.adx import compute_adx


def _supertrend_signal(df) -> dict:
    st = compute_supertrend(df)
    direction = st["direction"].iloc[-1]
    has_prev = len(st) >= 2
    prev_direction = st["direction"].iloc[-2] if has_prev else direction
    flipped = has_prev and direction != prev_direction
    return {"direction": direction, "prev_direction": prev_direction,
            "flipped_today": bool(flipped), "value": float(st["supertrend"].iloc[-1])}


def _trend_at(close, sma) -> str:
    if pd.isna(sma):
        return "neutral"
    return "bullish" if float(close) > float(sma) else "bearish"


def _trend_signal(df) -> dict:
    sma_series = compute_trend(df)["sma"]
    sma = sma_series.iloc[-1]
    direction = _trend_at(df["close"].iloc[-1], sma)
    if len(df) >= 2:
        prev_direction = _trend_at(df["close"].iloc[-2], sma_series.iloc[-2])
    else:
        prev_direction = direction
    return {"direction": direction, "prev_direction": prev_direction,
            "sma": None if pd.isna(sma) else float(sma)}


def _adx_dir_at(adx, plus, minus, strength_threshold) -> str:
    if pd.isna(adx) or float(adx) < strength_threshold:
        return "neutral"
    return "bullish" if float(plus) > float(minus) else "bearish"


def _adx_signal(df, strength_threshold) -> dict:
    a = compute_adx(df)
    adx = a["adx"].iloc[-1]
    plus = a["plus_di"].iloc[-1]
    minus = a["minus_di"].iloc[-1]
    direction = _adx_dir_at(adx, plus, minus, strength_threshold)
    if len(a) >= 2:
        prev_direction = _adx_dir_at(
            a["adx"].iloc[-2], a["plus_di"].iloc[-2], a["minus_di"].iloc[-2], strength_threshold)
    else:
        prev_direction = direction
    strong = direction != "neutral"
    return {
        "direction": direction,
        "prev_direction": prev_direction,
        "adx": None if pd.isna(adx) else float(adx),
        "plus_di": None if pd.isna(plus) else float(plus),
        "minus_di": None if pd.isna(minus) else float(minus),
        "strong": strong,
    }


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
