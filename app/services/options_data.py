"""
期权数据服务 — yfinance（免费）
获取：Put/Call Ratio、IV、近月期权结构
"""
import asyncio
import yfinance as yf
from dataclasses import dataclass
from functools import partial


@dataclass
class OptionsSnapshot:
    ticker: str
    put_call_volume_ratio: float | None   # Put成交量 / Call成交量
    put_call_oi_ratio: float | None       # Put持仓量 / Call持仓量
    atm_iv: float | None                  # 平值期权隐含波动率（%）
    iv_label: str                         # 低/正常/偏高/极高
    nearest_expiry: str | None
    call_volume: int | None
    put_volume: int | None
    error: str | None = None


def _fetch_options_sync(ticker: str) -> OptionsSnapshot:
    try:
        t = yf.Ticker(ticker)
        expiries = t.options
        if not expiries:
            return OptionsSnapshot(ticker=ticker, put_call_volume_ratio=None,
                                   put_call_oi_ratio=None, atm_iv=None,
                                   iv_label="无数据", nearest_expiry=None,
                                   call_volume=None, put_volume=None)

        # 取最近到期日（跳过太近的，取14天以上的第一个）
        from datetime import date, datetime
        today = date.today()
        target_expiry = expiries[0]
        for exp in expiries:
            exp_date = datetime.strptime(exp, "%Y-%m-%d").date()
            if (exp_date - today).days >= 14:
                target_expiry = exp
                break

        chain = t.option_chain(target_expiry)
        calls = chain.calls
        puts = chain.puts

        if calls.empty or puts.empty:
            return OptionsSnapshot(ticker=ticker, put_call_volume_ratio=None,
                                   put_call_oi_ratio=None, atm_iv=None,
                                   iv_label="无数据", nearest_expiry=target_expiry,
                                   call_volume=None, put_volume=None)

        total_call_vol = int(calls["volume"].fillna(0).sum())
        total_put_vol = int(puts["volume"].fillna(0).sum())
        total_call_oi = int(calls["openInterest"].fillna(0).sum())
        total_put_oi = int(puts["openInterest"].fillna(0).sum())

        pc_vol = round(total_put_vol / total_call_vol, 2) if total_call_vol > 0 else None
        pc_oi = round(total_put_oi / total_call_oi, 2) if total_call_oi > 0 else None

        # 平值 IV：找最接近当前价格的 Call
        current_price = t.fast_info.get("lastPrice") or t.info.get("currentPrice", 0)
        if current_price and not calls.empty:
            calls_sorted = calls.copy()
            calls_sorted["dist"] = abs(calls_sorted["strike"] - current_price)
            atm_call = calls_sorted.nsmallest(1, "dist").iloc[0]
            atm_iv = round(float(atm_call.get("impliedVolatility", 0) or 0) * 100, 1)
        else:
            atm_iv = None

        iv_label = _iv_label(atm_iv)

        return OptionsSnapshot(
            ticker=ticker,
            put_call_volume_ratio=pc_vol,
            put_call_oi_ratio=pc_oi,
            atm_iv=atm_iv,
            iv_label=iv_label,
            nearest_expiry=target_expiry,
            call_volume=total_call_vol,
            put_volume=total_put_vol,
        )

    except Exception as e:
        return OptionsSnapshot(ticker=ticker, put_call_volume_ratio=None,
                               put_call_oi_ratio=None, atm_iv=None,
                               iv_label="错误", nearest_expiry=None,
                               call_volume=None, put_volume=None,
                               error=str(e))


def _iv_label(iv: float | None) -> str:
    if iv is None: return "无数据"
    if iv < 25:    return "低波动"
    if iv < 45:    return "正常"
    if iv < 70:    return "偏高"
    return "极高"


async def get_options_snapshot(ticker: str) -> OptionsSnapshot:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, partial(_fetch_options_sync, ticker))


async def get_options_batch(tickers: list[str]) -> dict[str, OptionsSnapshot]:
    results = await asyncio.gather(*[get_options_snapshot(t) for t in tickers])
    return {r.ticker: r for r in results}
