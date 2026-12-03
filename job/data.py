import pandas as pd


def _default_downloader(symbol: str, period: str = "1y") -> pd.DataFrame:
    import yfinance as yf

    return yf.download(symbol, period=period, interval="1d", auto_adjust=False, progress=False)


def _normalize(frame: pd.DataFrame) -> pd.DataFrame:
    if isinstance(frame.columns, pd.MultiIndex):
        frame = frame.copy()
        frame.columns = [c[0] for c in frame.columns]
    frame = frame.rename(columns={c: c.lower() for c in frame.columns})
    return frame[["open", "high", "low", "close", "volume"]]


def fetch_prices(symbols, *, period: str = "1y", retries: int = 3, downloader=None) -> dict:
    download = downloader if downloader is not None else (lambda s: _default_downloader(s, period))
    out = {}
    for symbol in symbols:
        for attempt in range(retries):
            try:
                frame = download(symbol)
                if frame is None or frame.empty:
                    break
                out[symbol] = _normalize(frame)
                break
            except Exception:
                continue
    return out
