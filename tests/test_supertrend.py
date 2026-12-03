from job.indicators.supertrend import compute_supertrend


def test_supertrend_bullish_on_uptrend(rising_frame):
    result = compute_supertrend(rising_frame)
    assert result["direction"].iloc[-1] == "bullish"
    assert result["supertrend"].iloc[-1] < rising_frame["close"].iloc[-1]


def test_supertrend_bearish_on_downtrend(falling_frame):
    result = compute_supertrend(falling_frame)
    assert result["direction"].iloc[-1] == "bearish"
    assert result["supertrend"].iloc[-1] > falling_frame["close"].iloc[-1]


def test_supertrend_detects_flip(frame_factory):
    # falls for 40 bars then rises for 40 -> must flip to bullish by the end
    closes = list(range(90, 50, -1)) + list(range(50, 90))
    result = compute_supertrend(frame_factory(closes))
    directions = list(result["direction"])
    assert "bearish" in directions and "bullish" in directions
    assert result["direction"].iloc[-1] == "bullish"


def test_supertrend_preserves_index(rising_frame):
    result = compute_supertrend(rising_frame)
    assert list(result.index) == list(rising_frame.index)
