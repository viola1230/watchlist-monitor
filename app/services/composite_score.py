"""
综合评分引擎 — 将多维信号合并为 0-100 分
"""
from dataclasses import dataclass
from app.services.sentiment import SentimentResult
from app.services.options_data import OptionsSnapshot
from app.services.technicals import TechnicalSnapshot, compute_distribution_days


@dataclass
class CompositeScore:
    total: int                  # 0-100 综合分
    grade: str                  # A+ / A / B / C / D
    rs_score: int               # RS评分贡献 (0-30)
    trend_score: int            # 趋势贡献 (0-20)
    strategy_score: int         # 策略阶段贡献 (0-20)
    sentiment_score: int        # 情绪贡献 (0-15)
    options_score: int          # 期权情绪贡献 (0-10)
    volume_score: int           # 量比贡献 (0-5)
    market_factor: float        # 大盘系数 (0.5-1.0)
    signal: str                 # 主要信号描述


TREND_MAP = {"STRONG": 20, "HEALTHY": 14, "WEAK": 7, "BROKEN": 0}
STRATEGY_MAP = {"high": 20, "medium": 13, "low": 6, "avoid": 0}


def compute_composite(
    snap: TechnicalSnapshot,
    sentiment: SentimentResult | None,
    options: OptionsSnapshot | None,
    spy_bars: list[dict],
    strategy_priority: str = "medium",
) -> CompositeScore:

    # ── 1. RS评分 (0-30) ──
    rs_raw = snap.rs_rating or 50
    rs_score = int(rs_raw * 30 / 99)

    # ── 2. 趋势状态 (0-20) ──
    trend_score = TREND_MAP.get(snap.trend_status, 0)

    # ── 3. 策略阶段 (0-20) ──
    strategy_score = STRATEGY_MAP.get(strategy_priority, 13)

    # ── 4. 情绪评分 (0-15) ──
    if sentiment and sentiment.article_count > 0:
        # -1~1 → 0~15
        sentiment_score = int((sentiment.score + 1) / 2 * 15)
    else:
        sentiment_score = 7  # 中性默认

    # ── 5. 期权情绪 (0-10) ──
    options_score = 5  # 默认中性
    if options and options.put_call_volume_ratio is not None:
        pcr = options.put_call_volume_ratio
        if pcr < 0.5:    options_score = 10   # 极度看涨
        elif pcr < 0.8:  options_score = 8
        elif pcr < 1.2:  options_score = 5    # 中性
        elif pcr < 1.5:  options_score = 3
        else:            options_score = 0    # 极度看跌

    # ── 6. 量比 (0-5) ──
    vr = snap.volume_ratio or 1.0
    if vr >= 2.0:   volume_score = 5
    elif vr >= 1.5: volume_score = 4
    elif vr >= 1.0: volume_score = 3
    elif vr >= 0.7: volume_score = 2
    else:           volume_score = 1

    # ── 7. 大盘环境系数 ──
    dist_days = compute_distribution_days(spy_bars)
    if dist_days >= 5:   market_factor = 0.6
    elif dist_days >= 3: market_factor = 0.8
    else:                market_factor = 1.0

    raw = rs_score + trend_score + strategy_score + sentiment_score + options_score + volume_score
    total = min(100, int(raw * market_factor))

    # ── 等级 ──
    if total >= 80:   grade = "A+"
    elif total >= 65: grade = "A"
    elif total >= 50: grade = "B"
    elif total >= 35: grade = "C"
    else:             grade = "D"

    # ── 主信号描述 ──
    signals = []
    if rs_raw >= 85:       signals.append(f"RS强势({int(rs_raw)})")
    if snap.trend_status == "STRONG": signals.append("趋势强")
    if sentiment and sentiment.score >= 0.2: signals.append("情绪偏正面")
    if sentiment and sentiment.score <= -0.2: signals.append("情绪偏负面")
    if options and options.put_call_volume_ratio and options.put_call_volume_ratio < 0.6:
        signals.append("期权看涨")
    if snap.volume_ratio and snap.volume_ratio >= 2: signals.append(f"放量{snap.volume_ratio:.1f}x")
    if dist_days >= 5: signals.append("大盘警戒")

    signal = " · ".join(signals) if signals else "信号平淡"

    return CompositeScore(
        total=total, grade=grade,
        rs_score=rs_score, trend_score=trend_score,
        strategy_score=strategy_score, sentiment_score=sentiment_score,
        options_score=options_score, volume_score=volume_score,
        market_factor=market_factor, signal=signal,
    )


def grade_color(grade: str) -> str:
    return {"A+": "🟢", "A": "🔵", "B": "🟡", "C": "🟠", "D": "🔴"}.get(grade, "⚪")
