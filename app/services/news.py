import httpx
from datetime import datetime, timedelta
from app.core.config import get_settings

settings = get_settings()


class NewsClient:
    def __init__(self):
        self.client = httpx.AsyncClient(timeout=30)

    async def fetch_newsapi(self, ticker: str, company_name: str = "") -> list[dict]:
        """NewsAPI.org — 英文新闻，免费层每日100次"""
        query = f'"{ticker}" OR "{company_name}"' if company_name else ticker
        r = await self.client.get(
            "https://newsapi.org/v2/everything",
            params={
                "q": query,
                "language": "en",
                "sortBy": "publishedAt",
                "from": (datetime.utcnow() - timedelta(days=1)).strftime("%Y-%m-%d"),
                "pageSize": 20,
                "apiKey": settings.news_api_key,
            },
        )
        r.raise_for_status()
        articles = r.json().get("articles", [])
        return [
            {
                "source": a["source"]["name"],
                "title": a["title"],
                "url": a["url"],
                "summary": a.get("description", ""),
                "published_at": a["publishedAt"],
            }
            for a in articles
            if a.get("title") and "[Removed]" not in a.get("title", "")
        ]

    async def fetch_polygon_news(self, ticker: str) -> list[dict]:
        """Polygon.io 自带新闻接口，与行情数据同一 key"""
        from app.core.config import get_settings
        key = get_settings().polygon_api_key
        r = await self.client.get(
            "https://api.polygon.io/v2/reference/news",
            params={"ticker": ticker, "limit": 20, "apiKey": key, "order": "desc"},
        )
        r.raise_for_status()
        results = r.json().get("results", [])
        return [
            {
                "source": item.get("publisher", {}).get("name", ""),
                "title": item["title"],
                "url": item["article_url"],
                "summary": item.get("description", ""),
                "published_at": item["published_utc"],
            }
            for item in results
        ]

    async def close(self):
        await self.client.aclose()
