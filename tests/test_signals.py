import pandas as pd
from job.signals import build_signals


def test_signals_uptrend_all_bullish(frame_factory):
    df = frame_factory(list(range(10, 260)))  # 250 bars, strong uptrend
    sig = build_signals(df)
    assert sig["supertrend"]["direction"] == "bullish"
    assert sig["trend_200d"]["direction"] == "bullish"
    assert sig["adx"]["direction"] == "bullish"
    assert sig["adx"]["strong"] is True
    assert isinstance(sig["supertrend"]["flipped_today"], bool)


def test_trend_neutral_when_insufficient_history(frame_factory):
    df = frame_factory(list(range(10, 60)))  # 50 bars < 200
    sig = build_signals(df)
    assert sig["trend_200d"]["direction"] == "neutral"
    assert sig["trend_200d"]["sma"] is None


def test_adx_neutral_when_weak(frame_factory):
    df = frame_factory([50.0] * 250)  # flat -> weak trend
    sig = build_signals(df)
    assert sig["adx"]["direction"] == "neutral"
    assert sig["adx"]["strong"] is False


def test_flip_detected(frame_factory):
    closes = list(range(90, 50, -1)) + list(range(50, 90))
    sig = build_signals(frame_factory(closes))
    assert sig["supertrend"]["direction"] == "bullish"
