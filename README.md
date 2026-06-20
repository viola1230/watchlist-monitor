# Watchlist Monitor

A full-stack investment watchlist system with daily Feishu (Lark) reports, covering:

- **Technical analysis**: EMA21, MA50/200, RS Rating, trend classification, pattern detection (VCP / Cup-with-Handle / Flat Base / Double Bottom)
- **Strategy classification**: 8 strategy phases (pullback-to-EMA21, controlled consolidation, extended trend, etc.)
- **Sentiment scoring**: News sentiment via VADER with finance-domain boosters
- **Options signals**: Put/Call ratio, ATM implied volatility via yfinance
- **Composite scoring**: 0–100 weighted score combining RS + trend + strategy + sentiment + options + volume
- **Alert engine**: P0/P1/P2 priority alerts for breakouts, options flow, insider trades, pattern pivots
- **Market dashboard**: SPY / QQQ / SMH / 10Y Treasury yield with distribution day tracker
- **Scheduled Feishu reports**: 6 daily pushes split by content type

## Tech Stack

| Layer | Stack |
|-------|-------|
| Backend | Python 3.10 · FastAPI · APScheduler |
| Data | yfinance (free, no API key) · NewsAPI · Feishu Open API |
| NLP | VADER Sentiment (finance-tuned) |
| Frontend | Next.js 16 · TypeScript · Tailwind CSS |
| Charts | TradingView Lightweight Charts |

## Quick Start

### 1. Clone & configure

```bash
git clone https://github.com/YOUR_USERNAME/watchlist-monitor.git
cd watchlist-monitor
cp .env.example .env
# Fill in: NEWS_API_KEY, FEISHU_APP_ID, FEISHU_APP_SECRET, FEISHU_CHAT_ID
```

### 2. Backend

```bash
uv sync
# Test a Feishu report (run once to get FEISHU_CHAT_ID from output)
uv run python scripts/send_test_report.py NVDA AAPL TSLA
```

### 3. Scheduler (runs 6 reports/day)

```bash
uv run python run_scheduler.py
```

Schedule (Beijing time / CST):

| Time | Type | Content |
|------|------|---------|
| 09:00 | News | Overnight news · earnings · analyst ratings |
| 16:00 | News | Pre-market news |
| 20:00 | News | Pre-open final check |
| 21:30 | Market | US open snapshot (09:30 ET) |
| 00:30 | Market | Midday snapshot (12:30 ET) |
| 04:00 | Market | Close full report + options (16:00 ET) |

### 4. Frontend dashboard

```bash
cd frontend
cp .env.local.example .env.local  # add NEWS_API_KEY
npm install
npm run dev
# Open http://localhost:3000
```

## Feishu Bot Setup

1. Open Feishu → Create a group (even a solo group works)
2. Group Settings → Bots → Add custom bot → search your app name
3. Copy the `chat_id` from the first run of `scripts/send_test_report.py`
4. Add to `.env`: `FEISHU_CHAT_ID=oc_xxx...`

## Watchlist Format

Edit `frontend/data/watchlist.json` to add your tickers:

```json
{
  "groups": [
    {
      "id": "ai-compute",
      "name": "AI算力",
      "holdings": [
        { "ticker": "NVDA", "market": "US", "thesis": "AI算力龙头" }
      ]
    }
  ]
}
```

Supported markets: `US` · `CN` (A-share, e.g. `300308.SZ`) · `JP` (e.g. `6758.T`) · `KR` (e.g. `005930.KS`) · `HK`

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NEWS_API_KEY` | ✅ | [newsapi.org](https://newsapi.org) free tier |
| `FEISHU_APP_ID` | ✅ | Feishu custom app App ID |
| `FEISHU_APP_SECRET` | ✅ | Feishu custom app secret |
| `FEISHU_CHAT_ID` | ✅ | Target group chat ID |
| `DATABASE_URL` | optional | PostgreSQL (for future phases) |
| `POLYGON_API_KEY` | optional | Legacy, replaced by yfinance |
