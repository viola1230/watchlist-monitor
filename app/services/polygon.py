import httpx
from datetime import date, timedelta
from app.core.config import get_settings

settings = get_settings()
BASE = "https://api.polygon.io"


class PolygonClient:
    def __init__(self):
        self.key = settings.polygon_api_key
        self.client = httpx.AsyncClient(timeout=30)

    async def get_daily_bars(self, ticker: str, days: int = 252) -> list[dict]:
        end = date.today()
        start = end - timedelta(days=days)
        url = f"{BASE}/v2/aggs/ticker/{ticker}/range/1/day/{start}/{end}"
        r = await self.client.get(url, params={"apiKey": self.key, "adjusted": True, "sort": "asc"})
        r.raise_for_status()
        data = r.json()
        return data.get("results", [])

    async def get_market_status(self) -> dict:
        """大盘状态：用最近2日 aggs 计算 SPY/QQQ 涨跌幅（免费层兼容）"""
        import asyncio
        async def _chg(ticker):
            bars = await self.get_daily_bars(ticker, days=5)
            if len(bars) < 2:
                return ticker, 0.0, bars[-1]["c"] if bars else 0
            chg = (bars[-1]["c"] - bars[-2]["c"]) / bars[-2]["c"] * 100
            return ticker, round(chg, 2), round(bars[-1]["c"], 2)

        results = await asyncio.gather(_chg("SPY"), _chg("QQQ"), _chg("VIXY"))
        return {ticker: {"todaysChangePerc": chg, "close": price} for ticker, chg, price in results}

    async def get_ticker_detail(self, ticker: str) -> dict:
        url = f"{BASE}/v3/reference/tickers/{ticker}"
        r = await self.client.get(url, params={"apiKey": self.key})
        r.raise_for_status()
        return r.json().get("results", {})

    async def close(self):
        await self.client.aclose()
