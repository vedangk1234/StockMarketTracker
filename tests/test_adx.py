from job.indicators.adx import compute_adx


def test_plus_di_dominates_in_uptrend(rising_frame):
    result = compute_adx(rising_frame)
    assert result["plus_di"].iloc[-1] > result["minus_di"].iloc[-1]


def test_minus_di_dominates_in_downtrend(falling_frame):
    result = compute_adx(falling_frame)
    assert result["minus_di"].iloc[-1] > result["plus_di"].iloc[-1]


def test_adx_strong_in_persistent_trend(rising_frame):
    result = compute_adx(rising_frame)
    assert result["adx"].iloc[-1] > 25


def test_adx_columns_and_index(rising_frame):
    result = compute_adx(rising_frame)
    assert set(result.columns) == {"adx", "plus_di", "minus_di"}
    assert list(result.index) == list(rising_frame.index)


def test_adx_flat_input_does_not_crash(frame_factory):
    df = frame_factory([50.0] * 30)  # constant price -> plus_di + minus_di == 0
    result = compute_adx(df)
    assert set(result.columns) == {"adx", "plus_di", "minus_di"}
    assert len(result) == len(df)
