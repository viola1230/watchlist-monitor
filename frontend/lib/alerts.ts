// 预警规则引擎

import type { TickerSnapshot } from "./analyze";
import type { CompositeScore } from "./composite";
import type { OptionsSnapshot } from "./options";
import type { PatternResult } from "./patterns";
import type { InsiderSummary } from "./insider";
import { computeDistributionDays, type Bar } from "./polygon";

export type AlertPriority = "P0" | "P1" | "P2";
export type AlertCategory = "breakout" | "options" | "insider" | "sentiment" | "market" | "pattern" | "volume";

export interface Alert {
  ticker: string;
  priority: AlertPriority;
  category: AlertCategory;
  title: string;
  detail: string;
  emoji: string;
}

export function generateAlerts(
  snap: TickerSnapshot,
  composite: CompositeScore | null,
  options: OptionsSnapshot | null,
  pattern: PatternResult,
  insider: InsiderSummary | null,
  sentimentScore: number | null,
  spyBars: Bar[],
): Alert[] {
  const alerts: Alert[] = [];
  const t = snap.ticker;

  // ── P0：立即推送 ──

  // 内部人大额买入（>$500K）
  if (insider?.bigBuys.length) {
    const topBuy = insider.bigBuys[0];
    const val = topBuy.totalValue ?? 0;
    if (val >= 500_000) {
      alerts.push({
        ticker: t, priority: "P0", category: "insider",
        title: "内部人大额买入",
        detail: `${topBuy.filerName}(${topBuy.title}) 买入 $${(val / 1000).toFixed(0)}K · ${topBuy.date}`,
        emoji: "🟢",
      });
    }
  }

  // 期权极度异常（P/C < 0.4，看涨信号极强）
  if (options?.putCallVolumeRatio !== null && options?.putCallVolumeRatio !== undefined) {
    if (options.putCallVolumeRatio < 0.4) {
      alerts.push({
        ticker: t, priority: "P0", category: "options",
        title: "期权极度看涨",
        detail: `Put/Call Ratio ${options.putCallVolumeRatio.toFixed(2)} (极低) · IV ${options.atmIV ?? "—"}%`,
        emoji: "🚀",
      });
    } else if (options.putCallVolumeRatio > 2.0) {
      alerts.push({
        ticker: t, priority: "P0", category: "options",
        title: "期权极度看跌",
        detail: `Put/Call Ratio ${options.putCallVolumeRatio.toFixed(2)} (极高) · IV ${options.atmIV ?? "—"}%`,
        emoji: "⚠️",
      });
    }
  }

  // ── P1：1小时内推送 ──

  // 形态突破（有明确 pivot 且接近）
  if (pattern.found && pattern.pivot !== null) {
    const distFromPivot = ((snap.close - pattern.pivot) / pattern.pivot) * 100;
    if (Math.abs(distFromPivot) < 2) {
      alerts.push({
        ticker: t, priority: "P1", category: "pattern",
        title: `${pattern.label} — 接近买点`,
        detail: `Pivot $${pattern.pivot} · 现价 $${snap.close} (${distFromPivot > 0 ? "已突破" : "距" + Math.abs(distFromPivot).toFixed(1) + "%"}) · 质量${pattern.quality}`,
        emoji: distFromPivot > 0 ? "📈" : "🎯",
      });
    }
  }

  // 放量异动（>3x 均量）
  if ((snap.volumeRatio ?? 0) >= 3) {
    alerts.push({
      ticker: t, priority: "P1", category: "volume",
      title: "异常放量",
      detail: `量比 ${snap.volumeRatio!.toFixed(1)}x · 今日成交 ${(snap.volume / 1_000_000).toFixed(1)}M`,
      emoji: "⚡",
    });
  }

  // 综合评分骤升（A+）
  if (composite?.grade === "A+") {
    alerts.push({
      ticker: t, priority: "P1", category: "breakout",
      title: "综合评分 A+",
      detail: `评分 ${composite.total}/100 · ${composite.signal}`,
      emoji: "🟢",
    });
  }

  // RS 进入 90+
  if ((snap.rsRating ?? 0) >= 90) {
    alerts.push({
      ticker: t, priority: "P1", category: "breakout",
      title: `RS评分 ${snap.rsRating} — 强势区间`,
      detail: `趋势 ${snap.trendStatus} · 策略 ${snap.strategy.label}`,
      emoji: "💪",
    });
  }

  // ── P2：每日汇总 ──

  // 情绪急剧负面
  if (sentimentScore !== null && sentimentScore <= -0.35) {
    alerts.push({
      ticker: t, priority: "P2", category: "sentiment",
      title: "情绪明显负面",
      detail: `情绪分 ${sentimentScore.toFixed(2)} · 注意新闻风险`,
      emoji: "🟠",
    });
  }

  // 内部人净卖出（计划外）
  if (insider && insider.netBuyValue < -300_000) {
    alerts.push({
      ticker: t, priority: "P2", category: "insider",
      title: "内部人近期净卖出",
      detail: `净卖出 $${Math.abs(insider.netBuyValue / 1000).toFixed(0)}K（过去90天）`,
      emoji: "🟡",
    });
  }

  // 大盘分布日过多
  const distDays = computeDistributionDays(spyBars);
  if (distDays >= 5 && snap.strategy.priority === "high") {
    alerts.push({
      ticker: t, priority: "P2", category: "market",
      title: "大盘警戒期 — 降低仓位",
      detail: `分布日 ${distDays}/5 · 建议不追高`,
      emoji: "⚠️",
    });
  }

  // 按优先级排序
  const ORDER: Record<AlertPriority, number> = { P0: 0, P1: 1, P2: 2 };
  return alerts.sort((a, b) => ORDER[a.priority] - ORDER[b.priority]);
}

export function alertBadgeColor(priority: AlertPriority): string {
  return { P0: "text-red-400 bg-red-500/10", P1: "text-yellow-400 bg-yellow-500/10", P2: "text-slate-400 bg-slate-500/10" }[priority];
}
