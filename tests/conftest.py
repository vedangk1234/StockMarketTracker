import numpy as np
import pandas as pd
import pytest


def _frame(closes):
    closes = np.asarray(closes, dtype="float64")
    idx = pd.date_range("2024-01-01", periods=len(closes), freq="D")
    high = closes + 1.0
    low = closes - 1.0
    open_ = closes
    volume = np.full(len(closes), 1000.0)
    return pd.DataFrame(
        {"open": open_, "high": high, "low": low, "close": closes, "volume": volume},
        index=idx,
    )


@pytest.fixture
def rising_frame():
    return _frame(list(range(10, 90)))  # strong uptrend, 80 bars


@pytest.fixture
def falling_frame():
    return _frame(list(range(90, 10, -1)))  # strong downtrend, 80 bars


@pytest.fixture
def frame_factory():
    return _frame
