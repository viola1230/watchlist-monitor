import httpx
from app.core.config import get_settings

settings = get_settings()
BASE = "https://backend.simfin.com/api/v3"


class SimfinClient:
    def __init__(self):
        self.client = httpx.AsyncClient(
            timeout=30,
            headers={"Authorization": f"api-key {settings.simfin_api_key}"},
        )

    async def get_income_statements(self, ticker: str, period: str = "quarterly") -> list[dict]:
        """获取损益表，period: annual | quarterly | ttm"""
        r = await self.client.get(
            f"{BASE}/companies/statements/compact",
            params={"ticker": ticker, "statements": "pl", "period": period, "fyear": ""},
        )
        r.raise_for_status()
        return r.json()

    async def get_balance_sheet(self, ticker: str) -> list[dict]:
        r = await self.client.get(
            f"{BASE}/companies/statements/compact",
            params={"ticker": ticker, "statements": "bs", "period": "quarterly"},
        )
        r.raise_for_status()
        return r.json()

    async def get_cashflow(self, ticker: str) -> list[dict]:
        r = await self.client.get(
            f"{BASE}/companies/statements/compact",
            params={"ticker": ticker, "statements": "cf", "period": "quarterly"},
        )
        r.raise_for_status()
        return r.json()

    def parse_latest_fundamentals(self, income_data: list) -> dict:
        """从 Simfin 响应中解析最新一期关键指标"""
        if not income_data:
            return {}
        item = income_data[0] if isinstance(income_data[0], dict) else {}
        columns = item.get("columns", [])
        data = item.get("data", [[]])
        if not data or not data[0]:
            return {}
        row = dict(zip(columns, data[0]))
        return {
            "period": row.get("Report Date", ""),
            "revenue": row.get("Revenue", None),
            "gross_profit": row.get("Gross Profit", None),
            "net_income": row.get("Net Income", None),
            "eps_diluted": row.get("EPS Diluted", None),
        }

    async def close(self):
        await self.client.aclose()
