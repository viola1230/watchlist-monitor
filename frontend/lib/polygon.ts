// 数据源：Yahoo Finance（免费，无需 API Key）
// 原 Polygon 接口已替换

const YF_BASE = "https://query1.finance.yahoo.com";

export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface NewsItem {
  id: string;
  title: string;
  article_url: string;
  published_utc: string;
  description?: string;
  publisher: { name: string };
}

export interface TickerDetail {
  ticker: string;
  name: string;
  market_cap?: number;
  description?: string;
}

async function yfGet(path: string, params: Record<string, string> = {}) {
  const url = new URL(`${YF_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url.toString(), {
    next: { revalidate: 300 },
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`Yahoo Finance ${path} → ${res.status}`);
  return res.json();
}

export async function getBars(ticker: string, days = 252): Promise<Bar[]> {
  const period2 = "1y";
  const data = await yfGet(`/v8/finance/chart/${ticker}`, {
    interval: "1d",
    range: days > 252 ? "2y" : "1y",
  });

  const result = data?.chart?.result?.[0];
  if (!result) return [];

  const timestamps: number[] = result.timestamp ?? [];
  const q = result.indicators?.quote?.[0] ?? {};
  const opens: number[] = q.open ?? [];
  const highs: number[] = q.high ?? [];
  const lows: number[] = q.low ?? [];
  const closes: number[] = q.close ?? [];
  const volumes: number[] = q.volume ?? [];

  return timestamps
    .map((t, i) => ({
      t: t * 1000,
      o: opens[i],
      h: highs[i],
      l: lows[i],
      c: closes[i],
      v: volumes[i],
    }))
    .filter((b) => b.c != null && !isNaN(b.c));
}

export async function getNews(ticker: string): Promise<NewsItem[]> {
  // NewsAPI via 内部 API route（需要 API Key，放服务端）
  try {
    const res = await fetch(`/api/news?ticker=${ticker}`, { next: { revalidate: 900 } });
    if (!res.ok) return [];
    return res.json();
  } catch {
    return [];
  }
}

export async function getTickerDetail(ticker: string): Promise<TickerDetail | null> {
  try {
    const data = await yfGet(`/v8/finance/chart/${ticker}`, { interval: "1d", range: "5d" });
    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta) return null;
    return {
      ticker,
      name: meta.longName ?? meta.shortName ?? ticker,
      market_cap: meta.marketCap,
    };
  } catch {
    return null;
  }
}

// ── Technical computations（不变）──

export function computeMA(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

export function computeRS(closes: number[], spyCloses: number[]): number | null {
  if (closes.length < 63 || spyCloses.length < 63) return null;
  const perf = (arr: number[], n: number) =>
    (arr[arr.length - 1] - arr[arr.length - n]) / arr[arr.length - n];

  const w = [0.4, 0.2, 0.2, 0.2];
  const periods = [252, 63, 21, 5];
  let stockScore = 0;
  let spyScore = 0;

  for (let i = 0; i < periods.length; i++) {
    const n = Math.min(periods[i], closes.length, spyCloses.length);
    stockScore += w[i] * perf(closes, n);
    spyScore += w[i] * perf(spyCloses, n);
  }

  const relative = stockScore - spyScore;
  return Math.min(99, Math.max(1, Math.round(50 + relative * 300)));
}

export function computeDistributionDays(bars: Bar[], lookback = 25): number {
  const recent = bars.slice(-lookback);
  let count = 0;
  for (let i = 1; i < recent.length; i++) {
    const pct = (recent[i].c - recent[i - 1].c) / recent[i - 1].c;
    if (pct <= -0.002 && recent[i].v > recent[i - 1].v) count++;
  }
  return count;
}

export function getTrendStatus(
  close: number,
  ma50: number | null,
  ma150: number | null,
  ma200: number | null,
  pctFrom52High: number
): "STRONG" | "HEALTHY" | "WEAK" | "BROKEN" {
  const a50 = ma50 ? close > ma50 : false;
  const a150 = ma150 ? close > ma150 : false;
  const a200 = ma200 ? close > ma200 : false;
  if (a50 && a150 && a200 && pctFrom52High > -15) return "STRONG";
  if (a50 && a200) return "HEALTHY";
  if (a200) return "WEAK";
  return "BROKEN";
}
