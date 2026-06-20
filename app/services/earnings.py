"""
财报日历 + 分析师评级 — yfinance
"""
import asyncio
import yfinance as yf
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from functools import partial


@dataclass
class EarningsEvent:
    ticker: str
    earnings_date: str       # YYYY-MM-DD
    days_until: int
    eps_estimate: float | None
    revenue_estimate: float | None


@dataclass
class AnalystRating:
    ticker: str
    firm: str
    action: str              # upgrade / downgrade / initiated / reiterated
    from_grade: str | None
    to_grade: str
    date: str
    price_target: float | None


def _fetch_earnings_sync(ticker: str) -> EarningsEvent | None:
    try:
        t = yf.Ticker(ticker)
        cal = t.calendar
        if cal is None or cal.empty:
            return None
        today = date.today()
        # calendar 返回 DataFrame，列是日期，行是 Earnings Date 等
        if "Earnings Date" in cal.index:
            raw = cal.loc["Earnings Date"]
        elif hasattr(cal, "columns") and "Earnings Date" in cal.columns:
            raw = cal["Earnings Date"]
        else:
            return None

        # 取最近的未来财报日
        dates = [raw] if not hasattr(raw, "__iter__") else list(raw)
        future = [d for d in dates if hasattr(d, "date") and d.date() >= today]
        if not future:
            return None
        next_date = min(future)
        days = (next_date.date() - today).days
        if days > 30:
            return None  # 超过30天不预警

        eps = None
        rev = None
        try:
            info = t.info
            eps = info.get("epsForward") or info.get("epsCurrentYear")
            rev = info.get("revenueEstimate")
        except Exception:
            pass

        return EarningsEvent(
            ticker=ticker,
            earnings_date=next_date.strftime("%Y-%m-%d"),
            days_until=days,
            eps_estimate=eps,
            revenue_estimate=rev,
        )
    except Exception:
        return None


def _fetch_analyst_sync(ticker: str) -> list[AnalystRating]:
    try:
        t = yf.Ticker(ticker)
        upgrades = t.upgrades_downgrades
        if upgrades is None or upgrades.empty:
            return []
        # 取最近7天
        cutoff = datetime.now() - timedelta(days=7)
        recent = upgrades[upgrades.index >= cutoff]
        results = []
        for idx, row in recent.iterrows():
            action = str(row.get("Action", "")).lower()
            if action not in ("up", "down", "init", "main", "reit"):
                continue
            action_label = {
                "up": "upgrade", "down": "downgrade",
                "init": "initiated", "main": "maintained", "reit": "reiterated",
            }.get(action, action)
            results.append(AnalystRating(
                ticker=ticker,
                firm=str(row.get("Firm", "")),
                action=action_label,
                from_grade=str(row.get("FromGrade", "")) or None,
                to_grade=str(row.get("ToGrade", "")),
                date=idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10],
                price_target=None,
            ))
        return results[:5]
    except Exception:
        return []


async def get_earnings(ticker: str) -> EarningsEvent | None:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, partial(_fetch_earnings_sync, ticker))


async def get_analyst_ratings(ticker: str) -> list[AnalystRating]:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, partial(_fetch_analyst_sync, ticker))


async def get_earnings_batch(tickers: list[str]) -> dict[str, EarningsEvent | None]:
    results = await asyncio.gather(*[get_earnings(t) for t in tickers])
    return {t: r for t, r in zip(tickers, results)}


async def get_analyst_batch(tickers: list[str]) -> dict[str, list[AnalystRating]]:
    results = await asyncio.gather(*[get_analyst_ratings(t) for t in tickers])
    return {t: r for t, r in zip(tickers, results)}
