"""
行情 / 期权 / 综合评分 简报
触发时间（北京时间）：21:30 / 00:30 / 04:00
"""
import asyncio
import logging
from datetime import datetime, timezone, timedelta

from app.services.market_data import get_bars, get_market_status
from app.services.news import NewsClient
from app.services.options_data import get_options_batch
from app.services.sentiment import score_articles
from app.services.technicals import analyze
from app.services.composite_score import compute_composite
from app.services.feishu import FeishuClient, _fmt_chg
from app.tasks.news_report import _load_us_tickers

logger = logging.getLogger(__name__)
CST = timezone(timedelta(hours=8))

SLOT_LABELS = {
    21: "🔔 开盘快照（09:30 ET）",
    0:  "📊 午盘快照（12:30 ET）",
    4:  "📋 收盘完整简报（16:00 ET）",
}

# 简化版策略分类
def _classify_strategy(bars: list[dict]) -> tuple[str, str]:
    closes = [b["c"] for b in bars]
    if len(closes) < 65:
        return "avoid", "数据不足"
    close = closes[-1]
    ma20 = sum(closes[-20:]) / 20
    ma60 = sum(closes[-60:]) / 60
    ma20_prev = sum(closes[-30:-10]) / 20
    k = 2 / 22
    ema21 = closes[0]
    for c in closes:
        ema21 = c * k + ema21 * (1 - k)
    ema21_dist = (close - ema21) / ema21 * 100
    t20 = close > ma20 and ma20 > ma20_prev
    t60 = close > ma60
    if not t20 and not t60:
        return "avoid", "弱势/破位"
    if t60 and not t20 and ema21_dist < -2:
        return "avoid", "趋势预警"
    if t60 and not t20 and abs(ema21_dist) <= 5:
        return "high", "回踩EMA21"
    if t20 and t60 and ema21_dist > 8:
        return "medium", "超买延伸"
    if t20 and t60:
        return "medium", "健康趋势"
    return "low", "急反弹"


async def run_market_report(chat_id: str):
    hour = datetime.now(CST).hour
    slot_label = SLOT_LABELS.get(hour, f"📈 行情快照 {datetime.now(CST).strftime('%H:%M')}")
    is_close = hour == 4  # 收盘简报更完整

    tickers = _load_us_tickers()
    logger.info(f"[MarketReport] {slot_label} · {len(tickers)} 只")

    news_client = NewsClient()
    feishu = FeishuClient()

    try:
        # 并发拉数据
        spy_bars, market_status = await asyncio.gather(
            get_bars("SPY", "1y"),
            get_market_status(),
        )

        bar_results = await asyncio.gather(
            *[get_bars(t, "1y") for t in tickers],
            return_exceptions=True,
        )
        bars_map = {
            t: r for t, r in zip(tickers, bar_results)
            if isinstance(r, list) and len(r) >= 10
        }

        # 期权（仅收盘简报）
        options_map = {}
        if is_close:
            opt_results = await get_options_batch(list(bars_map.keys()))
            options_map = opt_results

        # 新闻情绪
        news_results = await asyncio.gather(
            *[news_client.fetch_polygon_news(t) for t in bars_map],
            return_exceptions=True,
        )
        news_map = {
            t: (r if isinstance(r, list) else [])
            for t, r in zip(bars_map.keys(), news_results)
        }

        # 计算快照 + 评分
        report_rows = []
        for t, bars in bars_map.items():
            snap = analyze(t, bars, spy_bars)
            articles = news_map.get(t, [])
            sentiment = score_articles(articles)
            options_snap = options_map.get(t)
            priority, strat_label = _classify_strategy(bars)
            score = compute_composite(snap, sentiment, options_snap, spy_bars, priority)

            # 生成预警
            alerts = []
            if score.total >= 80:
                alerts.append(f"🟢 A+ {score.total}/100")
            if (snap.volume_ratio or 0) >= 3:
                alerts.append(f"⚡ 放量{snap.volume_ratio:.1f}x")
            if (snap.rs_rating or 0) >= 90:
                alerts.append(f"💪 RS {snap.rs_rating}")
            if options_snap and options_snap.put_call_volume_ratio and options_snap.put_call_volume_ratio < 0.4:
                alerts.append(f"🚀 P/C极低{options_snap.put_call_volume_ratio:.2f}")

            report_rows.append({
                "ticker": t,
                "snap": snap,
                "score": score,
                "strat_label": strat_label,
                "sentiment": sentiment.score,
                "options": options_snap,
                "alerts": alerts,
            })

        # 按综合评分排序
        report_rows.sort(key=lambda x: x["score"].total, reverse=True)

        # 构建飞书卡片
        from app.services.technicals import compute_distribution_days
        from datetime import date

        dist_days = compute_distribution_days(spy_bars)
        spy_chg = market_status.get("SPY", {}).get("todaysChangePerc", 0)
        qqq_chg = market_status.get("QQQ", {}).get("todaysChangePerc", 0)
        spy_close = market_status.get("SPY", {}).get("close", 0)
        qqq_close = market_status.get("QQQ", {}).get("close", 0)

        mkt_text = ("⚠️ 分布日警戒" if dist_days >= 5 else "🟡 趋势受压" if dist_days >= 3 else "🟢 上涨确认")
        mkt_color = "red" if dist_days >= 5 else "yellow" if dist_days >= 3 else "green"
        now_str = datetime.now(CST).strftime("%Y-%m-%d %H:%M")

        elements = []
        elements.append({"tag": "div", "text": {"tag": "lark_md", "content": (
            f"**{slot_label}** · {now_str}\n"
            f"SPY ${spy_close} {_fmt_chg(spy_chg)} | QQQ ${qqq_close} {_fmt_chg(qqq_chg)} | {mkt_text} 分布日{dist_days}/5"
        )}})
        elements.append({"tag": "hr"})

        # 前10只标的
        for row in report_rows[:10]:
            snap = row["snap"]
            score = row["score"]
            trend_icon = {"STRONG": "🟢", "HEALTHY": "🔵", "WEAK": "🟡", "BROKEN": "🔴"}[snap.trend_status]
            alert_str = " ".join(row["alerts"])

            line1 = f"**{snap.ticker}** {trend_icon} | 评分 **{score.total}/{score.grade}** | {_fmt_chg(snap.change_pct)} {alert_str}"
            line2 = f"RS {snap.rs_rating or '—'} | 策略:{row['strat_label']} | 情绪{row['sentiment']:+.2f}"

            if is_close and row["options"]:
                opt = row["options"]
                line2 += f" | P/C {opt.put_call_volume_ratio or '—'} | IV {opt.atm_iv or '—'}%"

            elements.append({"tag": "div", "text": {"tag": "lark_md", "content": f"{line1}\n{line2}"}})

        elements.append({"tag": "hr"})

        # 低优先级 / 规避区
        avoid = [r for r in report_rows if r["score"].grade in ("C", "D")][:5]
        if avoid:
            lines = ["**⚠️ 低评分标的**"]
            for r in avoid:
                lines.append(f"• {r['snap'].ticker} {r['score'].total}/100 ({r['score'].grade}) — {r['strat_label']}")
            elements.append({"tag": "div", "text": {"tag": "lark_md", "content": "\n".join(lines)}})

        elements.append({
            "tag": "note",
            "elements": [{"tag": "plain_text", "content": f"Watchlist Monitor · 行情报 · {now_str}"}],
        })

        card = {
            "config": {"wide_screen_mode": True},
            "header": {
                "title": {"tag": "plain_text", "content": f"📈 {slot_label}"},
                "template": mkt_color,
            },
            "elements": elements,
        }

        ok = await feishu.send_card(chat_id, card)
        logger.info(f"[MarketReport] 发送{'成功' if ok else '失败'}")

    finally:
        await news_client.close()
        await feishu.close()
