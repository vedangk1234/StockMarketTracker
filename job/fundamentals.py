def _default_info_provider(symbol: str) -> dict:
    import yfinance as yf

    return yf.Ticker(symbol).info


def fetch_fundamentals(yf_symbol: str, *, info_provider=None) -> dict | None:
    provider = info_provider or _default_info_provider
    try:
        info = provider(yf_symbol)
    except Exception:
        return None
    return {
        "pe": info.get("trailingPE"),
        "market_cap": info.get("marketCap"),
        "week52_high": info.get("fiftyTwoWeekHigh"),
        "week52_low": info.get("fiftyTwoWeekLow"),
    }
