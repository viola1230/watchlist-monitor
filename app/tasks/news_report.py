"""
新闻 / 财报 / 分析师 简报
触发时间（北京时间）：09:00 / 16:00 / 20:00
"""
import asyncio
import logging
import json
from datetime import datetime, timezone, timedelta

from app.services.news import NewsClient
from app.services.earnings import get_earnings_batch, get_analyst_batch
from app.services.sentiment import score_articles, sentiment_emoji
from app.services.feishu import FeishuClient

logger = logging.getLogger(__name__)

CST = timezone(timedelta(hours=8))

# 静态 watchlist（不依赖数据库，简化 Phase 1 启动）
# 从 JSON 文件读取
import json, os, pathlib

_WL_PATH = pathlib.Path(__file__).parent.parent.parent / "frontend" / "data" / "watchlist.json"

def _load_us_tickers() -> list[str]:
    try:
        data = json.loads(_WL_PATH.read_text())
        tickers = []
        for g in data.get("groups", []):
            for h in g.get("holdings", []):
                m = h.get("market", "US")
                t = h["ticker"]
                if m == "US" and not t.endswith((".T", ".KS", ".SZ", ".SS")):
                    tickers.append(t)
        return list(dict.fromkeys(tickers))  # 去重保序
    except Exception:
        return ["NVDA", "AAPL", "TSLA"]


SLOT_LABELS = {
    9:  "🌅 早报（隔夜消息）",
    16: "🌆 午报（盘前消息）",
    20: "🌙 晚报（开盘前确认）",
}


async def run_news_report(chat_id: str):
    hour = datetime.now(CST).hour
    slot_label = SLOT_LABELS.get(hour, f"📋 消息简报 {datetime.now(CST).strftime('%H:%M')}")

    tickers = _load_us_tickers()
    logger.info(f"[NewsReport] {slot_label} · {len(tickers)} 只标的")

    news_client = NewsClient()
    feishu = FeishuClient()

    try:
        # 并发拉新闻 + 财报日历 + 分析师评级
        news_tasks = [news_client.fetch_polygon_news(t) for t in tickers]
        all_news_results = await asyncio.gather(*news_tasks, return_exceptions=True)

        news_map = {}
        for t, result in zip(tickers, all_news_results):
            if isinstance(result, list):
                news_map[t] = result
            else:
                news_map[t] = []

        earnings_map = await get_earnings_batch(tickers)
        analyst_map = await get_analyst_batch(tickers)

        # ── 构建卡片 ──
        today = datetime.now(CST).strftime("%Y-%m-%d %H:%M")
        elements = []

        # 标题区
        elements.append({
            "tag": "div",
            "text": {"tag": "lark_md", "content": f"**{slot_label}** · {today}"},
        })
        elements.append({"tag": "hr"})

        # 1. 近期财报预警
        upcoming = [(t, e) for t, e in earnings_map.items() if e and e.days_until <= 7]
        upcoming.sort(key=lambda x: x[1].days_until)
        if upcoming:
            lines = ["**📅 近7天财报**"]
            for t, e in upcoming:
                eps_note = f"EPS预期 ${e.eps_estimate:.2f}" if e.eps_estimate else ""
                lines.append(f"• **{t}** {e.earnings_date}（{e.days_until}天后）{eps_note}")
            elements.append({"tag": "div", "text": {"tag": "lark_md", "content": "\n".join(lines)}})
            elements.append({"tag": "hr"})

        # 2. 分析师评级变动
        all_ratings = [(t, r) for t, rs in analyst_map.items() for r in rs]
        upgrades = [(t, r) for t, r in all_ratings if r.action in ("upgrade", "initiated")]
        downgrades = [(t, r) for t, r in all_ratings if r.action == "downgrade"]

        if upgrades or downgrades:
            lines = ["**📊 分析师评级变动（近7天）**"]
            for t, r in upgrades[:5]:
                lines.append(f"🟢 **{t}** {r.firm} {r.action.upper()} → {r.to_grade}")
            for t, r in downgrades[:5]:
                lines.append(f"🔴 **{t}** {r.firm} {r.action.upper()} → {r.to_grade}")
            elements.append({"tag": "div", "text": {"tag": "lark_md", "content": "\n".join(lines)}})
            elements.append({"tag": "hr"})

        # 3. 新闻热点（情绪排序，选出最重要的）
        ticker_sentiments = []
        for t, articles in news_map.items():
            if not articles:
                continue
            s = score_articles(articles)
            if abs(s.score) >= 0.1 or articles:  # 有情绪信号或有新闻
                ticker_sentiments.append((t, s, articles))

        # 按绝对情绪分排序，先负面（风险）后正面
        ticker_sentiments.sort(key=lambda x: x[1].score)

        if ticker_sentiments:
            lines = ["**📰 新闻情绪摘要**"]
            for t, s, articles in ticker_sentiments[:8]:
                emoji = sentiment_emoji(s.score)
                top_headline = articles[0]["title"][:60] if articles else ""
                lines.append(f"{emoji} **{t}** ({s.score:+.2f}) {top_headline}...")
            elements.append({"tag": "div", "text": {"tag": "lark_md", "content": "\n".join(lines)}})

        elements.append({
            "tag": "note",
            "elements": [{"tag": "plain_text", "content": f"Watchlist Monitor · 新闻报 · {today}"}],
        })

        card = {
            "config": {"wide_screen_mode": True},
            "header": {
                "title": {"tag": "plain_text", "content": f"📰 {slot_label}"},
                "template": "blue",
            },
            "elements": elements,
        }

        ok = await feishu.send_card(chat_id, card)
        logger.info(f"[NewsReport] 发送{'成功' if ok else '失败'}")

    finally:
        await news_client.close()
        await feishu.close()
