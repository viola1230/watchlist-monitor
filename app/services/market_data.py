"""
行情数据服务 — 使用 yfinance（免费，无需 API Key，无限速）
替代原 polygon.py
"""
import yfinance as yf
import asyncio
from functools import partial


def _download_bars(ticker: str, period: str = "1y") -> list[dict]:
    """同步拉取日K线，返回统一格式 [{t, o, h, l, c, v}, ...]"""
    df = yf.download(ticker, period=period, interval="1d", auto_adjust=True, progress=False)
    if df.empty:
        return []
    records = []
    for ts, row in df.iterrows():
        records.append({
            "t": int(ts.timestamp() * 1000),
            "o": float(row["Open"].iloc[0] if hasattr(row["Open"], "iloc") else row["Open"]),
            "h": float(row["High"].iloc[0] if hasattr(row["High"], "iloc") else row["High"]),
            "l": float(row["Low"].iloc[0] if hasattr(row["Low"], "iloc") else row["Low"]),
            "c": float(row["Close"].iloc[0] if hasattr(row["Close"], "iloc") else row["Close"]),
            "v": int(row["Volume"].iloc[0] if hasattr(row["Volume"], "iloc") else row["Volume"]),
        })
    return records


def _download_bars_simple(ticker: str, period: str = "1y") -> list[dict]:
    """兼容不同版本 yfinance 的下载方法"""
    t = yf.Ticker(ticker)
    df = t.history(period=period, interval="1d", auto_adjust=True)
    if df.empty:
        return []
    return [
        {
            "t": int(ts.timestamp() * 1000),
            "o": float(row["Open"]),
            "h": float(row["High"]),
            "l": float(row["Low"]),
            "c": float(row["Close"]),
            "v": int(row["Volume"]),
        }
        for ts, row in df.iterrows()
    ]


async def get_bars(ticker: str, period: str = "1y") -> list[dict]:
    """异步包装，在线程池中执行 yfinance 同步调用"""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, partial(_download_bars_simple, ticker, period))


def _fetch_tnx_sync() -> dict:
    """十年期美债收益率（^TNX），yfinance 返回值已是百分比（如 4.25 = 4.25%）"""
    try:
        t = yf.Ticker("^TNX")
        df = t.history(period="5d", interval="1d")
        if df.empty or len(df) < 2:
            close = float(df["Close"].iloc[-1]) if not df.empty else 0.0
            return {"close": round(close, 3), "chg": 0.0, "chg_bp": 0}
        prev = float(df["Close"].iloc[-2])
        curr = float(df["Close"].iloc[-1])
        chg_bp = round((curr - prev) * 100, 1)   # 变动 bp（基点）
        chg_pct = round((curr - prev) / prev * 100, 2)
        return {"close": round(curr, 3), "chg": chg_pct, "chg_bp": chg_bp}
    except Exception:
        return {"close": 0.0, "chg": 0.0, "chg_bp": 0}


async def get_market_status() -> dict:
    """大盘状态：SPY / QQQ / SMH 涨跌幅 + 十年国债收益率"""
    loop = asyncio.get_event_loop()

    async def _chg(ticker: str) -> tuple:
        bars = await get_bars(ticker, period="5d")
        if len(bars) < 2:
            return ticker, 0.0, bars[-1]["c"] if bars else 0.0
        chg = (bars[-1]["c"] - bars[-2]["c"]) / bars[-2]["c"] * 100
        return ticker, round(chg, 2), round(bars[-1]["c"], 2)

    equity_results, tnx = await asyncio.gather(
        asyncio.gather(_chg("SPY"), _chg("QQQ"), _chg("SMH")),
        loop.run_in_executor(None, _fetch_tnx_sync),
    )

    status = {ticker: {"todaysChangePerc": chg, "close": price} for ticker, chg, price in equity_results}
    status["TNX"] = tnx  # {"close": 4.25, "chg": 0.5, "chg_bp": 2.1}
    return status
