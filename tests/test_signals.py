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


def test_prev_direction_present_in_steady_uptrend(frame_factory):
    # In a long, steady uptrend the prior bar is already bullish, so
    # prev_direction should match the current direction (no flip).
    df = frame_factory(list(range(10, 260)))
    sig = build_signals(df)
    for key in ("supertrend", "trend_200d", "adx"):
        assert "prev_direction" in sig[key]
    assert sig["supertrend"]["prev_direction"] == "bullish"
    assert sig["trend_200d"]["prev_direction"] == "bullish"
    assert sig["adx"]["prev_direction"] == "bullish"


def test_prev_direction_guarded_on_short_history(frame_factory):
    # With a single bar there is no prior bar; prev_direction must equal the
    # current direction so nothing is falsely reported as flipped today.
    df = frame_factory([42.0])
    sig = build_signals(df)
    for key in ("supertrend", "trend_200d", "adx"):
        assert sig[key]["prev_direction"] == sig[key]["direction"]
