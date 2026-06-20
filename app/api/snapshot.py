from fastapi import APIRouter, HTTPException
from app.services.polygon import PolygonClient
from app.services.news import NewsClient
from app.services.technicals import analyze, TechnicalSnapshot
import asyncio

router = APIRouter(prefix="/api/snapshot", tags=["snapshot"])


@router.get("/{ticker}")
async def get_snapshot(ticker: str):
    polygon = PolygonClient()
    news_client = NewsClient()
    try:
        bars, spy_bars, news = await asyncio.gather(
            polygon.get_daily_bars(ticker.upper(), days=300),
            polygon.get_daily_bars("SPY", days=300),
            news_client.fetch_polygon_news(ticker.upper()),
        )
        if not bars:
            raise HTTPException(404, f"No data for {ticker}")
        snap = analyze(ticker.upper(), bars, spy_bars)
        return {
            "technical": snap.__dict__,
            "news": news[:5],
        }
    finally:
        await polygon.close()
        await news_client.close()


@router.post("/report/trigger")
async def trigger_report():
    """手动触发简报（测试用）"""
    from app.tasks.daily_report import run_daily_report
    asyncio.create_task(run_daily_report())
    return {"status": "triggered"}
