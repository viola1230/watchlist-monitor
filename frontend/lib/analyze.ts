import { Bar, computeMA, computeRS, getTrendStatus } from "./polygon";
import { classifyStrategy, type StrategyInfo } from "./strategy";
import { detectPattern, type PatternResult } from "./patterns";

export interface TickerSnapshot {
  ticker: string;
  close: number;
  changePct: number;
  ma50: number | null;
  ma150: number | null;
  ma200: number | null;
  ema21: number | null;
  volume: number;
  avgVol50: number | null;
  volumeRatio: number | null;
  week52High: number;
  week52Low: number;
  pctFrom52High: number;
  rsRating: number | null;
  trendStatus: "STRONG" | "HEALTHY" | "WEAK" | "BROKEN";
  strategy: StrategyInfo;
  pattern: PatternResult;
  bars: Bar[];
}

export function analyzeticker(ticker: string, bars: Bar[], spyBars: Bar[]): TickerSnapshot {
  const closes = bars.map((b) => b.c);
  const volumes = bars.map((b) => b.v);

  const close = closes.at(-1)!;
  const prev = closes.at(-2) ?? close;
  const changePct = ((close - prev) / prev) * 100;

  const ma50 = computeMA(closes, 50);
  const ma150 = computeMA(closes, 150);
  const ma200 = computeMA(closes, 200);

  const vol = volumes.at(-1)!;
  const avgVol50Raw = computeMA(volumes, 50);
  const volumeRatio = avgVol50Raw ? vol / avgVol50Raw : null;

  const recent252 = bars.slice(-252);
  const week52High = Math.max(...recent252.map((b) => b.h));
  const week52Low = Math.min(...recent252.map((b) => b.l));
  const pctFrom52High = ((close - week52High) / week52High) * 100;

  const spyCloses = spyBars.map((b) => b.c);
  const rsRating = computeRS(closes, spyCloses);
  const trendStatus = getTrendStatus(close, ma50, ma150, ma200, pctFrom52High);

  const strategy = classifyStrategy(closes);
  const pattern = detectPattern(bars);

  return {
    ticker,
    close: +close.toFixed(2),
    changePct: +changePct.toFixed(2),
    ma50: ma50 ? +ma50.toFixed(2) : null,
    ma150: ma150 ? +ma150.toFixed(2) : null,
    ma200: ma200 ? +ma200.toFixed(2) : null,
    ema21: strategy.ema21 || null,
    volume: Math.round(vol),
    avgVol50: avgVol50Raw ? Math.round(avgVol50Raw) : null,
    volumeRatio: volumeRatio ? +volumeRatio.toFixed(2) : null,
    week52High: +week52High.toFixed(2),
    week52Low: +week52Low.toFixed(2),
    pctFrom52High: +pctFrom52High.toFixed(2),
    rsRating,
    trendStatus,
    strategy,
    pattern,
    bars,
  };
}
