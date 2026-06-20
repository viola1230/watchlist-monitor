// 趋势策略分类 — 基于 20天/60天趋势强弱 + EMA21 位置

export type StrategyType =
  | "pullback_to_ema21"
  | "controlled_consolidation"
  | "healthy_trend"
  | "extended_trend"
  | "rebound_extended"
  | "early_acceleration"
  | "trend_break_warning"
  | "weak_or_broken";

export interface StrategyInfo {
  type: StrategyType;
  label: string;
  rule: string;
  analysis: string;
  suggestion: string;
  color: string;        // Tailwind text color
  bgColor: string;      // Tailwind bg color
  priority: "high" | "medium" | "low" | "avoid";
  ema21: number;
  ema21Dist: number;    // % distance from EMA21 (positive = above)
  trend20Strong: boolean;
  trend60Strong: boolean;
}

function computeEMA(closes: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const result: number[] = [];
  let prev = closes[0];
  for (const c of closes) {
    prev = c * k + prev * (1 - k);
    result.push(prev);
  }
  return result;
}

function avgSlice(arr: number[], start: number, end: number): number {
  const s = arr.slice(start, end);
  return s.reduce((a, b) => a + b, 0) / s.length;
}

export function classifyStrategy(closes: number[]): StrategyInfo {
  if (closes.length < 65) {
    return makeInfo("weak_or_broken", closes, 0, false, false);
  }

  const ema21Arr = computeEMA(closes, 21);
  const ema21 = ema21Arr.at(-1)!;
  const close = closes.at(-1)!;

  // 20天趋势强弱：当前价 > MA20 且 MA20 上升
  const ma20Now = avgSlice(closes, -20, undefined as any);
  const ma20Prev = avgSlice(closes, -30, -10);
  const trend20Strong = close > ma20Now && ma20Now > ma20Prev;

  // 60天趋势强弱：当前价 > MA60 且 MA60 上升
  const ma60Now = avgSlice(closes, -60, undefined as any);
  const ma60Prev = avgSlice(closes, -70, -10);
  const trend60Strong = close > ma60Now && ma60Now > ma60Prev;

  // EMA21 距离
  const ema21Dist = ((close - ema21) / ema21) * 100; // 正数 = 在上方
  const nearEMA21 = Math.abs(ema21Dist) <= 5;
  const farAbove = ema21Dist > 8;
  const belowEMA21 = ema21Dist < -2;

  // EMA21 上弯（近5天 EMA21 斜率）
  const ema21Rising = ema21Arr.at(-1)! > ema21Arr.at(-6)!;

  // 可控整理：强趋势后近期波动收窄（Bollinger 带宽收窄）
  const recent10 = closes.slice(-10);
  const mean10 = recent10.reduce((a, b) => a + b, 0) / 10;
  const std10 = Math.sqrt(recent10.map((c) => (c - mean10) ** 2).reduce((a, b) => a + b, 0) / 10);
  const volatility = std10 / mean10;
  const isConsolidating = volatility < 0.025 && nearEMA21;

  let type: StrategyType;

  if (!trend20Strong && !trend60Strong) {
    type = "weak_or_broken";
  } else if (trend60Strong && !trend20Strong && belowEMA21) {
    type = "trend_break_warning";
  } else if (trend60Strong && !trend20Strong && nearEMA21) {
    type = "pullback_to_ema21";
  } else if (trend20Strong && trend60Strong && isConsolidating) {
    type = "controlled_consolidation";
  } else if (trend20Strong && trend60Strong && nearEMA21) {
    type = "healthy_trend";
  } else if (trend20Strong && trend60Strong && farAbove) {
    type = "extended_trend";
  } else if (trend20Strong && !trend60Strong && farAbove) {
    type = "rebound_extended";
  } else if (trend20Strong && !trend60Strong && ema21Rising) {
    type = "early_acceleration";
  } else {
    type = "healthy_trend";
  }

  return makeInfo(type, closes, ema21Dist, trend20Strong, trend60Strong, ema21);
}

function makeInfo(
  type: StrategyType,
  closes: number[],
  ema21Dist: number,
  trend20Strong: boolean,
  trend60Strong: boolean,
  ema21?: number,
): StrategyInfo {
  const map: Record<StrategyType, Omit<StrategyInfo, "type" | "ema21" | "ema21Dist" | "trend20Strong" | "trend60Strong">> = {
    pullback_to_ema21: {
      label: "回踩EMA21",
      rule: "60天强 · 20天转弱 · 价格回踩EMA21",
      analysis: "中期趋势还在，短线回调至均线，是健康的低吸/等待形态",
      suggestion: "主力观察池，等 Trigger Bar（放量阳线确认支撑）再入场",
      color: "text-blue-400", bgColor: "bg-blue-500/10",
      priority: "high",
    },
    controlled_consolidation: {
      label: "可控整理",
      rule: "强趋势后 · 价格缩量横盘整理",
      analysis: "不是最爆，但结构最稳，像趋势中继的旗形整理",
      suggestion: "优先级高，适合找二次启动的买点",
      color: "text-emerald-400", bgColor: "bg-emerald-500/10",
      priority: "high",
    },
    healthy_trend: {
      label: "健康趋势",
      rule: "20天强 + 60天强 + 贴近EMA21",
      analysis: "趋势健康推进，条件较宽，筛出来数量会比较多",
      suggestion: "作为基础趋势过滤器，配合其他信号使用",
      color: "text-teal-400", bgColor: "bg-teal-500/10",
      priority: "medium",
    },
    extended_trend: {
      label: "超买延伸",
      rule: "20天强 + 60天强 + 远离EMA21 >8%",
      analysis: "动量很强，但多数已涨远，容易追高被套",
      suggestion: "不直接追，等回踩EMA21或缩量整理后再看",
      color: "text-yellow-400", bgColor: "bg-yellow-500/10",
      priority: "medium",
    },
    rebound_extended: {
      label: "急反弹",
      rule: "20天强 + 60天弱 + 远离EMA21",
      analysis: "急反弹最猛，但稳定性差，均值容易被少数暴涨股拉高",
      suggestion: "适合短线观察，不适合无脑买入",
      color: "text-orange-400", bgColor: "bg-orange-500/10",
      priority: "low",
    },
    early_acceleration: {
      label: "早期加速",
      rule: "20天强 · 60天弱 · EMA21上弯",
      analysis: "早期修复信号，但失败率偏高，很多只是反弹不是反转",
      suggestion: "只做早期观察池，等60天趋势确认后再提升优先级",
      color: "text-purple-400", bgColor: "bg-purple-500/10",
      priority: "low",
    },
    trend_break_warning: {
      label: "趋势预警",
      rule: "60天强 · 20天弱 · 跌破EMA21",
      analysis: "很多强股回撤后仍会反弹，但本质是趋势失速预警",
      suggestion: "不作为买入策略，观察能否收复EMA21",
      color: "text-red-400", bgColor: "bg-red-500/10",
      priority: "avoid",
    },
    weak_or_broken: {
      label: "弱势/破位",
      rule: "20天弱 + 60天弱",
      analysis: "中短期趋势都弱，缺少顺风结构",
      suggestion: "排除或低优先级，等结构修复",
      color: "text-slate-500", bgColor: "bg-slate-500/10",
      priority: "avoid",
    },
  };

  return {
    type,
    ema21: ema21 ? +ema21.toFixed(2) : 0,
    ema21Dist: +ema21Dist.toFixed(1),
    trend20Strong,
    trend60Strong,
    ...map[type],
  };
}

export const PRIORITY_ORDER = { high: 0, medium: 1, low: 2, avoid: 3 };
