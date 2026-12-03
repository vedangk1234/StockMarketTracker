from dataclasses import dataclass, field


@dataclass
class Signals:
    supertrend: dict | None
    trend_200d: dict | None
    adx: dict | None

    def to_dict(self) -> dict:
        return {"supertrend": self.supertrend, "trend_200d": self.trend_200d, "adx": self.adx}


@dataclass
class StockSnapshot:
    symbol: str
    yf_symbol: str
    name: str
    in_nifty50: bool
    in_nifty100: bool
    new_to_index: bool
    open: float | None
    close: float | None
    signals: Signals
    fundamentals: dict | None
    news: dict | None

    def to_dict(self) -> dict:
        return {
            "symbol": self.symbol,
            "yf_symbol": self.yf_symbol,
            "name": self.name,
            "in_nifty50": self.in_nifty50,
            "in_nifty100": self.in_nifty100,
            "new_to_index": self.new_to_index,
            "open": self.open,
            "close": self.close,
            "signals": self.signals.to_dict(),
            "fundamentals": self.fundamentals,
            "news": self.news,
        }


@dataclass
class DaySnapshot:
    date: str
    generated_at: str
    index_changes: dict
    stocks: list = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "date": self.date,
            "generated_at": self.generated_at,
            "index_changes": self.index_changes,
            "stocks": [s.to_dict() for s in self.stocks],
        }
