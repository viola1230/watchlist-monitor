// 图形形态识别 — VCP / 杯柄 / 平底 / 双底

import type { Bar } from "./polygon";

export type PatternType = "vcp" | "cup_with_handle" | "flat_base" | "double_bottom" | "none";

export interface PatternResult {
  type: PatternType;
  label: string;
  description: string;
  pivot: number | null;       // 买点价格
  pivotLabel: string | null;
  quality: "A" | "B" | "C" | null;  // 形态质量
  found: boolean;
  details: string;
  startIndex: number;         // 形态起始 bar index（用于图表标注）
}

const NO_PATTERN: PatternResult = {
  type: "none", label: "无形态", description: "", pivot: null,
  pivotLabel: null, quality: null, found: false, details: "", startIndex: -1,
};

// ── 工具函数 ──

function avg(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stddev(arr: number[]): number {
  const m = avg(arr);
  return Math.sqrt(arr.map((x) => (x - m) ** 2).reduce((a, b) => a + b, 0) / arr.length);
}

function localMax(bars: Bar[], start: number, end: number): number {
  return Math.max(...bars.slice(start, end).map((b) => b.h));
}

function localMin(bars: Bar[], start: number, end: number): number {
  return Math.min(...bars.slice(start, end).map((b) => b.l));
}

// ── VCP（波动率收缩形态）──
// 特征：连续3次以上回调，每次幅度递减、成交量递减
export function detectVCP(bars: Bar[]): PatternResult {
  if (bars.length < 60) return NO_PATTERN;
  const recent = bars.slice(-60);

  // 找近60根K线的高点后的连续回调节点
  const closes = recent.map((b) => b.c);
  const volumes = recent.map((b) => b.v);

  // 识别局部高点（窗口内的相对高点）
  const peaks: number[] = [];
  for (let i = 5; i < recent.length - 5; i++) {
    if (recent[i].h === localMax(recent, i - 5, i + 5)) peaks.push(i);
  }

  if (peaks.length < 2) return NO_PATTERN;

  // 检查最近的2-3个峰值之间的回调是否递减
  const last3Peaks = peaks.slice(-3);
  const pullbacks: number[] = [];

  for (let i = 0; i < last3Peaks.length - 1; i++) {
    const peakPrice = recent[last3Peaks[i]].h;
    const troughPrice = localMin(recent, last3Peaks[i], last3Peaks[i + 1]);
    const pullbackPct = ((peakPrice - troughPrice) / peakPrice) * 100;
    pullbacks.push(pullbackPct);
  }

  if (pullbacks.length < 2) return NO_PATTERN;

  // 回调递减检查
  const contracting = pullbacks.every((p, i) => i === 0 || p < pullbacks[i - 1] * 0.8);
  if (!contracting) return NO_PATTERN;

  // 成交量收缩检查
  const recentVolAvg = avg(volumes.slice(-10));
  const earlyVolAvg = avg(volumes.slice(0, 20));
  const volContracting = recentVolAvg < earlyVolAvg * 0.7;

  // 最终高点作为 pivot
  const lastPeak = recent[last3Peaks.at(-1)!];
  const pivot = +(lastPeak.h * 1.01).toFixed(2); // pivot = 高点 +1%

  const quality = pullbacks[0] < 15 && volContracting ? "A"
    : pullbacks[0] < 25 ? "B" : "C";

  return {
    type: "vcp", label: "VCP 波动率收缩", found: true, quality,
    pivot, pivotLabel: `突破 $${pivot}`,
    description: "趋势中继形态，连续缩量缩幅整理后放量突破买入",
    details: `回调幅度：${pullbacks.map((p) => p.toFixed(1) + "%").join(" → ")} | 量比收缩：${volContracting ? "✅" : "❌"}`,
    startIndex: bars.length - 60 + last3Peaks[0],
  };
}

// ── 杯柄形态 ──
// 特征：U型底（回调15-35%），底部圆弧，柄部缩量回调 < 12%
export function detectCupWithHandle(bars: Bar[]): PatternResult {
  if (bars.length < 50) return NO_PATTERN;

  // 取近 60-120 根K线
  const window = bars.slice(-120);
  const n = window.length;

  const highs = window.map((b) => b.h);
  const lows = window.map((b) => b.l);

  // 找左侧高点（前1/3区间内的最高点）
  const leftThird = Math.floor(n / 3);
  const leftPeakIdx = highs.slice(0, leftThird).indexOf(Math.max(...highs.slice(0, leftThird)));
  const leftPeak = highs[leftPeakIdx];

  // 找底部（中间 1/3）
  const midStart = leftThird;
  const midEnd = Math.floor(n * 2 / 3);
  const bottomIdx = midStart + lows.slice(midStart, midEnd).indexOf(Math.min(...lows.slice(midStart, midEnd)));
  const bottom = lows[bottomIdx];

  // 找右侧高点（后 1/3）
  const rightStart = midEnd;
  const rightPeakIdx = rightStart + highs.slice(rightStart).indexOf(Math.max(...highs.slice(rightStart)));
  const rightPeak = highs[rightPeakIdx];

  // 杯深检查（15% - 35%）
  const cupDepth = ((leftPeak - bottom) / leftPeak) * 100;
  if (cupDepth < 12 || cupDepth > 40) return NO_PATTERN;

  // 右侧高点需接近左侧（在 5% 以内）
  const rimAsymmetry = Math.abs(rightPeak - leftPeak) / leftPeak * 100;
  if (rimAsymmetry > 5) return NO_PATTERN;

  // 柄部检查：右侧高点之后的回调
  const handleBars = window.slice(rightPeakIdx);
  if (handleBars.length < 3) return NO_PATTERN;
  const handleLow = Math.min(...handleBars.map((b) => b.l));
  const handleDepth = ((rightPeak - handleLow) / rightPeak) * 100;
  if (handleDepth > 15) return NO_PATTERN;

  // 柄部成交量是否收缩
  const handleVols = handleBars.map((b) => b.v);
  const priorVols = window.slice(Math.max(0, rightPeakIdx - 10), rightPeakIdx).map((b) => b.v);
  const volContracting = avg(handleVols) < avg(priorVols) * 0.8;

  const pivot = +(rightPeak * 1.005).toFixed(2);
  const quality: "A" | "B" | "C" = cupDepth < 25 && volContracting ? "A" : cupDepth < 33 ? "B" : "C";

  return {
    type: "cup_with_handle", label: "杯柄形态", found: true, quality,
    pivot, pivotLabel: `突破 $${pivot}（杯沿 +0.5%）`,
    description: "强趋势经典底部形态，杯深适中、柄部缩量为最佳买入信号",
    details: `杯深 ${cupDepth.toFixed(1)}% | 柄深 ${handleDepth.toFixed(1)}% | 量缩：${volContracting ? "✅" : "❌"}`,
    startIndex: bars.length - 120 + leftPeakIdx,
  };
}

// ── 平底整理 ──
// 特征：回调 < 15%，横向整理 20+ 根K线
export function detectFlatBase(bars: Bar[]): PatternResult {
  if (bars.length < 30) return NO_PATTERN;
  const recent = bars.slice(-40);
  const highs = recent.map((b) => b.h);
  const lows = recent.map((b) => b.l);
  const baseHigh = Math.max(...highs);
  const baseLow = Math.min(...lows);
  const depth = ((baseHigh - baseLow) / baseHigh) * 100;
  if (depth > 15) return NO_PATTERN;

  // 成交量是否整体收缩
  const volumes = recent.map((b) => b.v);
  const firstHalfVol = avg(volumes.slice(0, 20));
  const secondHalfVol = avg(volumes.slice(20));
  const volContracting = secondHalfVol < firstHalfVol * 0.85;

  const pivot = +(baseHigh * 1.005).toFixed(2);
  const quality: "A" | "B" | "C" = depth < 8 && volContracting ? "A" : depth < 12 ? "B" : "C";

  return {
    type: "flat_base", label: "平底整理", found: true, quality,
    pivot, pivotLabel: `突破 $${pivot}`,
    description: "强趋势中的低波动整理，突破高点+0.5%为买入信号",
    details: `整理幅度 ${depth.toFixed(1)}% | 量缩：${volContracting ? "✅" : "❌"} | 持续 ${recent.length} 根K线`,
    startIndex: bars.length - 40,
  };
}

// ── 双底形态 ──
export function detectDoubleBottom(bars: Bar[]): PatternResult {
  if (bars.length < 40) return NO_PATTERN;
  const recent = bars.slice(-60);
  const lows = recent.map((b) => b.l);

  // 找两个低点
  const firstBottomIdx = lows.indexOf(Math.min(...lows.slice(0, 30)));
  const secondBottomIdx = 30 + lows.slice(30).indexOf(Math.min(...lows.slice(30)));

  const firstBottom = lows[firstBottomIdx];
  const secondBottom = lows[secondBottomIdx];

  // 第二底应略高于第一底（0-3%）
  const bottomDiff = ((secondBottom - firstBottom) / firstBottom) * 100;
  if (bottomDiff < -2 || bottomDiff > 5) return NO_PATTERN;

  // 两底之间的中间高点
  const midHigh = Math.max(...recent.slice(firstBottomIdx, secondBottomIdx).map((b) => b.h));
  const leftPeak = Math.max(...recent.slice(0, firstBottomIdx).map((b) => b.h));
  const depth = ((leftPeak - firstBottom) / leftPeak) * 100;
  if (depth < 10 || depth > 40) return NO_PATTERN;

  // pivot = 中间高点
  const pivot = +(midHigh * 1.005).toFixed(2);
  const quality: "A" | "B" | "C" = bottomDiff >= 0 && depth < 25 ? "A" : depth < 33 ? "B" : "C";

  return {
    type: "double_bottom", label: "双底形态", found: true, quality,
    pivot, pivotLabel: `突破中点 $${pivot}`,
    description: "反转信号，第二底略高于第一底，突破中间高点买入",
    details: `底部差异 ${bottomDiff.toFixed(1)}% | 底深 ${depth.toFixed(1)}% | 中点 $${midHigh.toFixed(2)}`,
    startIndex: bars.length - 60 + firstBottomIdx,
  };
}

// ── 主入口：按优先级检测所有形态 ──
export function detectPattern(bars: Bar[]): PatternResult {
  const vcp = detectVCP(bars);
  if (vcp.found && (vcp.quality === "A" || vcp.quality === "B")) return vcp;

  const cup = detectCupWithHandle(bars);
  if (cup.found && (cup.quality === "A" || cup.quality === "B")) return cup;

  const flat = detectFlatBase(bars);
  if (flat.found && flat.quality === "A") return flat;

  const dbl = detectDoubleBottom(bars);
  if (dbl.found && dbl.quality === "A") return dbl;

  // 返回质量最好的（即使是C级）
  const all = [vcp, cup, flat, dbl].filter((p) => p.found);
  return all.length ? all[0] : NO_PATTERN;
}

export const PATTERN_COLOR: Record<PatternType, string> = {
  vcp: "text-violet-400",
  cup_with_handle: "text-blue-400",
  flat_base: "text-teal-400",
  double_bottom: "text-amber-400",
  none: "text-slate-600",
};

export const QUALITY_COLOR: Record<string, string> = {
  A: "text-emerald-400", B: "text-yellow-400", C: "text-orange-400",
};
