import pandas as pd


def compute_supertrend(df: pd.DataFrame, period: int = 10, multiplier: float = 3.0) -> pd.DataFrame:
    high, low, close = df["high"], df["low"], df["close"]
    hl2 = (high + low) / 2.0
    prev_close = close.shift(1)
    true_range = pd.concat(
        [high - low, (high - prev_close).abs(), (low - prev_close).abs()], axis=1
    ).max(axis=1)
    atr = true_range.ewm(alpha=1.0 / period, adjust=False).mean()

    upper = hl2 + multiplier * atr
    lower = hl2 - multiplier * atr

    final_upper = upper.copy()
    final_lower = lower.copy()
    for i in range(1, len(df)):
        final_upper.iloc[i] = (
            min(upper.iloc[i], final_upper.iloc[i - 1])
            if close.iloc[i - 1] <= final_upper.iloc[i - 1]
            else upper.iloc[i]
        )
        final_lower.iloc[i] = (
            max(lower.iloc[i], final_lower.iloc[i - 1])
            if close.iloc[i - 1] >= final_lower.iloc[i - 1]
            else lower.iloc[i]
        )

    supertrend = pd.Series(index=df.index, dtype="float64")
    direction = pd.Series(index=df.index, dtype="object")
    supertrend.iloc[0] = final_upper.iloc[0]
    direction.iloc[0] = "bearish"
    for i in range(1, len(df)):
        prev_on_upper = supertrend.iloc[i - 1] == final_upper.iloc[i - 1]
        if prev_on_upper:
            if close.iloc[i] <= final_upper.iloc[i]:
                supertrend.iloc[i], direction.iloc[i] = final_upper.iloc[i], "bearish"
            else:
                supertrend.iloc[i], direction.iloc[i] = final_lower.iloc[i], "bullish"
        else:
            if close.iloc[i] >= final_lower.iloc[i]:
                supertrend.iloc[i], direction.iloc[i] = final_lower.iloc[i], "bullish"
            else:
                supertrend.iloc[i], direction.iloc[i] = final_upper.iloc[i], "bearish"

    return pd.DataFrame({"supertrend": supertrend, "direction": direction}, index=df.index)
