// 综合评分引擎（前端版）
import type { TickerSnapshot } from "./analyze";
import type { OptionsSnapshot } from "./options";
import type { Bar } from "./polygon";
import { computeDistributionDays } from "./polygon";

export interface CompositeScore {
  total: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  gradeColor: string;
  breakdown: {
    rs: number;       // 0-30
    trend: number;    // 0-20
    strategy: number; // 0-20
    sentiment: number;// 0-15
    options: number;  // 0-10
    volume: number;   // 0-5
  };
  marketFactor: number;
  signal: string;
}

const TREND_SCORE: Record<string, number> = {
  STRONG: 20, HEALTHY: 14, WEAK: 7, BROKEN: 0,
};
const STRATEGY_SCORE: Record<string, number> = {
  high: 20, medium: 13, low: 6, avoid: 0,
};
const GRADE_COLOR: Record<string, string> = {
  "A+": "text-emerald-400", A: "text-blue-400",
  B: "text-yellow-400", C: "text-orange-400", D: "text-red-400",
};

export function computeComposite(
  snap: TickerSnapshot,
  sentimentScore: number | null,   // -1 to 1
  options: OptionsSnapshot | null,
  spyBars: Bar[],
): CompositeScore {
  // RS (0-30)
  const rs = Math.round((snap.rsRating ?? 50) * 30 / 99);

  // 趋势 (0-20)
  const trend = TREND_SCORE[snap.trendStatus] ?? 0;

  // 策略 (0-20)
  const strategy = STRATEGY_SCORE[snap.strategy.priority] ?? 13;

  // 情绪 (0-15)
  const sentiment = sentimentScore !== null
    ? Math.round(((sentimentScore + 1) / 2) * 15)
    : 7;

  // 期权 (0-10)
  let optScore = 5;
  const pcr = options?.putCallVolumeRatio;
  if (pcr !== null && pcr !== undefined) {
    if (pcr < 0.5)      optScore = 10;
    else if (pcr < 0.8) optScore = 8;
    else if (pcr < 1.2) optScore = 5;
    else if (pcr < 1.5) optScore = 3;
    else                optScore = 0;
  }

  // 量比 (0-5)
  const vr = snap.volumeRatio ?? 1;
  const vol = vr >= 2 ? 5 : vr >= 1.5 ? 4 : vr >= 1 ? 3 : vr >= 0.7 ? 2 : 1;

  // 大盘系数
  const distDays = computeDistributionDays(spyBars);
  const marketFactor = distDays >= 5 ? 0.6 : distDays >= 3 ? 0.8 : 1.0;

  const raw = rs + trend + strategy + sentiment + optScore + vol;
  const total = Math.min(100, Math.round(raw * marketFactor));

  const grade =
    total >= 80 ? "A+" :
    total >= 65 ? "A"  :
    total >= 50 ? "B"  :
    total >= 35 ? "C"  : "D";

  // 信号摘要
  const signals: string[] = [];
  if ((snap.rsRating ?? 0) >= 85) signals.push(`RS ${snap.rsRating}`);
  if (snap.trendStatus === "STRONG") signals.push("趋势强");
  if (snap.strategy.priority === "high") signals.push(snap.strategy.label);
  if (sentimentScore !== null && sentimentScore >= 0.2) signals.push("情绪正面");
  if (sentimentScore !== null && sentimentScore <= -0.2) signals.push("情绪负面");
  if (pcr !== null && pcr !== undefined && pcr < 0.6) signals.push("期权看涨");
  if (pcr !== null && pcr !== undefined && pcr > 1.5) signals.push("期权看跌");
  if ((snap.volumeRatio ?? 0) >= 2) signals.push(`放量${snap.volumeRatio!.toFixed(1)}x`);
  if (distDays >= 5) signals.push("大盘警戒");

  return {
    total,
    grade,
    gradeColor: GRADE_COLOR[grade] ?? "text-slate-400",
    breakdown: { rs, trend, strategy, sentiment, options: optScore, volume: vol },
    marketFactor,
    signal: signals.join(" · ") || "信号平淡",
  };
}
