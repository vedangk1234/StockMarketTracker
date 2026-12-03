import pandas as pd


def compute_trend(df: pd.DataFrame, window: int = 200) -> pd.DataFrame:
    sma = df["close"].rolling(window=window).mean()
    return pd.DataFrame({"sma": sma}, index=df.index)
