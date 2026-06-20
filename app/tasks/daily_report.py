import asyncio
import logging
from sqlalchemy import select
from app.core.database import AsyncSessionLocal
from app.models.watchlist import Holding, Market
from app.services.market_data import get_bars, get_market_status
from app.services.news import NewsClient
from app.services.technicals import analyze, TechnicalSnapshot
from app.services.feishu import FeishuClient

logger = logging.getLogger(__name__)

FEISHU_CHAT_ID = ""  # 通过 scripts/send_test_report.py 首次运行后填入


async def collect_ticker_data(
    ticker: str,
    spy_bars: list[dict],
    news_client: NewsClient,
) -> tuple[TechnicalSnapshot | None, list[dict]]:
    try:
        bars = await get_bars(ticker, "1y")
        if len(bars) < 10:
            logger.warning(f"{ticker}: 行情数据不足")
            return None, []
        snap = analyze(ticker, bars, spy_bars)

        news = await news_client.fetch_polygon_news(ticker)
        if not news:
            news = await news_client.fetch_newsapi(ticker)

        return snap, news
    except Exception as e:
        logger.error(f"{ticker} 数据采集失败: {e}")
        return None, []


async def run_daily_report():
    if not FEISHU_CHAT_ID:
        logger.error("FEISHU_CHAT_ID 未配置，请先运行 scripts/send_test_report.py 获取 chat_id")
        return

    logger.info("开始生成每日 Watchlist 简报...")
    news_client = NewsClient()
    feishu = FeishuClient()

    try:
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Holding).where(Holding.market == Market.US))
            holdings = result.scalars().all()

        if not holdings:
            logger.info("Watchlist 为空，跳过简报")
            return

        tickers = list({h.ticker for h in holdings})

        spy_bars = await get_bars("SPY", "1y")
        market_status = await get_market_status()

        tasks = [collect_ticker_data(t, spy_bars, news_client) for t in tickers]
        results = await asyncio.gather(*tasks)

        snapshots: list[TechnicalSnapshot] = []
        news_by_ticker: dict[str, list[dict]] = {}

        for ticker, (snap, news) in zip(tickers, results):
            if snap:
                snapshots.append(snap)
                news_by_ticker[ticker] = news

        ok = await feishu.send_daily_report(FEISHU_CHAT_ID, snapshots, news_by_ticker, market_status, spy_bars)
        if ok:
            logger.info(f"每日简报发送成功，共 {len(snapshots)} 只标的")
        else:
            logger.error("飞书发送失败")

    finally:
        await news_client.close()
        await feishu.close()
