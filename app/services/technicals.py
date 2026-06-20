from dataclasses import dataclass


@dataclass
class TechnicalSnapshot:
    ticker: str
    close: float
    change_pct: float
    ma50: float | None
    ma150: float | None
    ma200: float | None
    volume: int
    avg_volume_50: float | None
    volume_ratio: float | None  # 当日量 / 50日均量
    week52_high: float
    week52_low: float
    pct_from_52w_high: float
    rs_rating: float | None  # 0-99，相对强度
    above_ma50: bool
    above_ma150: bool
    above_ma200: bool
    trend_status: str  # STRONG / HEALTHY / WEAK / BROKEN


def compute_ma(closes: list[float], period: int) -> float | None:
    if len(closes) < period:
        return None
    return sum(closes[-period:]) / period


def compute_rs_rating(returns_252: list[float], market_returns: list[float]) -> float | None:
    """
    简化 RS Rating：个股过去252日涨幅在全市场中的百分位。
    当只有单票时，用 vs SPY 的相对表现估算。
    """
    if len(returns_252) < 2 or len(market_returns) < 2:
        return None
    stock_perf = (returns_252[-1] - returns_252[0]) / returns_252[0]
    market_perf = (market_returns[-1] - market_returns[0]) / market_returns[0]
    relative = stock_perf - market_perf
    # 粗略映射到 0-99 分位
    rating = min(99, max(1, 50 + relative * 200))
    return round(rating, 1)


def analyze(ticker: str, bars: list[dict], spy_bars: list[dict] | None = None) -> TechnicalSnapshot:
    closes = [b["c"] for b in bars]
    volumes = [b["v"] for b in bars]

    close = closes[-1]
    prev_close = closes[-2] if len(closes) > 1 else close
    change_pct = (close - prev_close) / prev_close * 100

    ma50 = compute_ma(closes, 50)
    ma150 = compute_ma(closes, 150)
    ma200 = compute_ma(closes, 200)

    volume = int(volumes[-1])
    avg_vol = compute_ma(volumes, 50)
    volume_ratio = round(volume / avg_vol, 2) if avg_vol else None

    week52_high = max(b["h"] for b in bars[-252:]) if len(bars) >= 252 else max(b["h"] for b in bars)
    week52_low = min(b["l"] for b in bars[-252:]) if len(bars) >= 252 else min(b["l"] for b in bars)
    pct_from_high = (close - week52_high) / week52_high * 100

    spy_closes = [b["c"] for b in spy_bars] if spy_bars else []
    rs = compute_rs_rating(closes, spy_closes) if spy_closes else None

    above50 = close > ma50 if ma50 else False
    above150 = close > ma150 if ma150 else False
    above200 = close > ma200 if ma200 else False

    if above50 and above150 and above200 and pct_from_high > -10:
        trend = "STRONG"
    elif above50 and above200:
        trend = "HEALTHY"
    elif above200:
        trend = "WEAK"
    else:
        trend = "BROKEN"

    return TechnicalSnapshot(
        ticker=ticker,
        close=round(close, 2),
        change_pct=round(change_pct, 2),
        ma50=round(ma50, 2) if ma50 else None,
        ma150=round(ma150, 2) if ma150 else None,
        ma200=round(ma200, 2) if ma200 else None,
        volume=volume,
        avg_volume_50=round(avg_vol, 0) if avg_vol else None,
        volume_ratio=volume_ratio,
        week52_high=round(week52_high, 2),
        week52_low=round(week52_low, 2),
        pct_from_52w_high=round(pct_from_high, 2),
        rs_rating=rs,
        above_ma50=above50,
        above_ma150=above150,
        above_ma200=above200,
        trend_status=trend,
    )


def compute_distribution_days(spy_bars: list[dict], lookback: int = 25) -> int:
    """
    CANSLIM 分布日：大盘放量下跌 0.2%+（近25个交易日内）
    """
    recent = spy_bars[-lookback:] if len(spy_bars) >= lookback else spy_bars
    count = 0
    for i in range(1, len(recent)):
        prev = recent[i - 1]
        curr = recent[i]
        pct_chg = (curr["c"] - prev["c"]) / prev["c"]
        vol_up = curr["v"] > prev["v"]
        if pct_chg <= -0.002 and vol_up:
            count += 1
    return count
