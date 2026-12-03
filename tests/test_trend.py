import pandas as pd
from job.indicators.trend import compute_trend


def test_sma_is_nan_before_window(frame_factory):
    df = frame_factory(list(range(0, 50)))
    result = compute_trend(df, window=200)
    assert result["sma"].isna().all()


def test_sma_equals_mean_of_window(frame_factory):
    df = frame_factory([10.0] * 200)
    result = compute_trend(df, window=200)
    assert result["sma"].iloc[-1] == 10.0


def test_sma_preserves_index(frame_factory):
    df = frame_factory(list(range(0, 250)))
    result = compute_trend(df, window=200)
    assert list(result.index) == list(df.index)
    assert not pd.isna(result["sma"].iloc[-1])
