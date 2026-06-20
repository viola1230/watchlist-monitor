"""
完整简报发送（Phase 1-3）
用法：uv run python scripts/send_test_report.py [TICKER1 TICKER2 ...]
"""
import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.services.market_data import get_bars, get_market_status
from app.services.news import NewsClient
from app.services.technicals import analyze
from app.services.sentiment import score_articles
from app.services.options_data import get_options_snapshot
from app.services.composite_score import compute_composite
from app.services.feishu import FeishuClient

# 简化版策略分类（Python 版）
STRATEGY_PRIORITY_MAP = {
    "STRONG": "high", "HEALTHY": "medium", "WEAK": "low", "BROKEN": "avoid",
}


def detect_pattern_simple(bars: list[dict]) -> dict:
    """简化版形态检测（Python）"""
    if len(bars) < 40:
        return {"found": False}
    closes = [b["c"] for b in bars]
    recent = bars[-40:]
    high = max(b["h"] for b in recent)
    low = min(b["l"] for b in recent)
    depth = (high - low) / high * 100
    if depth < 15:
        return {
            "found": True, "label": "平底整理", "quality": "B" if depth < 10 else "C",
            "pivot_label": f"突破 ${high * 1.005:.2f}",
        }
    return {"found": False}


def classify_strategy(trend_status: str, bars: list[dict]) -> tuple[str, str, str]:
    """返回 (priority, label, suggestion)"""
    closes = [b["c"] for b in bars]
    if len(closes) < 65:
        return "avoid", "数据不足", "观察"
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
        return "avoid", "弱势/破位", "排除或低优先级"
    if t60 and not t20 and ema21_dist < -2:
        return "avoid", "趋势预警", "不作为买入策略"
    if t60 and not t20 and abs(ema21_dist) <= 5:
        return "high", "回踩EMA21", "等 Trigger Bar 确认支撑后入场"
    if t20 and t60 and ema21_dist > 8:
        return "medium", "超买延伸", "不直接追，等回踩EMA21"
    if t20 and t60:
        return "medium", "健康趋势", "可持仓，观察量能变化"
    if t20 and not t60:
        return "low", "急反弹", "短线观察，不无脑买"
    return "medium", "健康趋势", "正常持仓"


async def collect_ticker(ticker: str, spy_bars: list[dict], news_client: NewsClient) -> dict | None:
    try:
        bars = await get_bars(ticker, "1y")
        if len(bars) < 10:
            return None
        snap = analyze(ticker, bars, spy_bars)

        # 新闻 + 情绪
        news = await news_client.fetch_polygon_news(ticker)
        if not news:
            news = await news_client.fetch_newsapi(ticker)
        sentiment_result = score_articles(news)

        # 期权（仅美股）
        options_snap = None
        options_dict = None
        if not ticker.endswith((".T", ".KS", ".SZ", ".SS")):
            options_snap = await get_options_snapshot(ticker)
            options_dict = {
                "put_call_volume_ratio": options_snap.put_call_volume_ratio,
                "atm_iv": options_snap.atm_iv,
                "iv_label": options_snap.iv_label,
            }

        # 综合评分
        priority, strat_label, strat_suggestion = classify_strategy(snap.trend_status, bars)
        composite = compute_composite(snap, sentiment_result, options_snap, spy_bars, priority)

        # 形态
        pattern = detect_pattern_simple(bars)

        # 简易预警
        alerts = []
        if composite.total >= 80:
            alerts.append({"priority": "P1", "emoji": "🟢", "title": "综合评分 A+", "detail": f"{composite.total}/100 · {composite.signal}"})
        if (snap.volume_ratio or 0) >= 3:
            alerts.append({"priority": "P1", "emoji": "⚡", "title": "异常放量", "detail": f"量比 {snap.volume_ratio:.1f}x"})
        if (snap.rs_rating or 0) >= 90:
            alerts.append({"priority": "P1", "emoji": "💪", "title": f"RS {snap.rs_rating} — 强势", "detail": snap.trend_status})
        if options_snap and options_snap.put_call_volume_ratio and options_snap.put_call_volume_ratio < 0.4:
            alerts.append({"priority": "P0", "emoji": "🚀", "title": "期权极度看涨", "detail": f"P/C {options_snap.put_call_volume_ratio:.2f}"})

        k = 2 / 22
        ema21 = bars[0]["c"]
        for b in bars:
            ema21 = b["c"] * k + ema21 * (1 - k)
        ema21_dist = round((snap.close - ema21) / ema21 * 100, 1)

        return {
            "ticker": ticker,
            "snap": snap,
            "sentiment": sentiment_result.score,
            "options": options_dict,
            "pattern": pattern,
            "composite_score": composite.total,
            "composite_grade": composite.grade,
            "strategy_label": strat_label,
            "strategy_suggestion": strat_suggestion,
            "ema21_dist": ema21_dist,
            "alerts": alerts,
        }
    except Exception as e:
        print(f"  ⚠️ {ticker} 失败: {e}")
        return None


async def main(tickers: list[str]):
    feishu = FeishuClient()

    print("验证飞书凭证...")
    token = await feishu.get_token()
    print(f"✅ {token[:20]}...")

    chats = await feishu.list_chats()
    if not chats:
        print("❌ 机器人未加入任何群组")
        await feishu.close()
        return

    target = chats[0] if len(chats) == 1 else chats[int(input("选择群编号: ").strip())]
    chat_id = target["chat_id"]
    print(f"目标群：{target.get('name')}\n")

    news_client = NewsClient()
    try:
        print("拉取 SPY...", flush=True)
        spy_bars = await get_bars("SPY", "1y")
        market_status = await get_market_status()

        print(f"采集 {len(tickers)} 只标的...", flush=True)
        results = await asyncio.gather(*[collect_ticker(t, spy_bars, news_client) for t in tickers])
        report_data = [r for r in results if r]

        for r in report_data:
            s = r["snap"]
            print(f"  {s.ticker}: {r['composite_score']}/100({r['composite_grade']}) "
                  f"情绪{r['sentiment']:+.2f} "
                  f"策略:{r['strategy_label']} "
                  f"{'形态:' + r['pattern']['label'] if r['pattern']['found'] else ''}")

        print(f"\n发送简报 ({len(report_data)} 只)...", flush=True)
        ok = await feishu.send_daily_report(chat_id, report_data, market_status, spy_bars)
        print("✅ 发送成功！" if ok else "❌ 发送失败")

    finally:
        await news_client.close()
        await feishu.close()


if __name__ == "__main__":
    tickers = sys.argv[1:] if len(sys.argv) > 1 else ["NVDA", "MU", "LITE", "SNDK", "AVGO"]
    asyncio.run(main(tickers))
