"use client";

import { useEffect, useRef } from "react";
import type { Bar } from "@/lib/polygon";
import type { StrategyInfo } from "@/lib/strategy";

interface Props {
  bars: Bar[];
  ma50: number | null;
  ma200: number | null;
  strategy: StrategyInfo;
}

function computeEMAArr(closes: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const result: number[] = [];
  let prev = closes[0];
  for (const c of closes) {
    prev = c * k + prev * (1 - k);
    result.push(prev);
  }
  return result;
}

export function MiniChart({ bars, ma50, ma200, strategy }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current || bars.length === 0) return;
    let chart: any;

    (async () => {
      const { createChart, ColorType, CandlestickSeries, LineSeries } = await import("lightweight-charts");

      chart = createChart(ref.current!, {
        width: ref.current!.clientWidth,
        height: 340,
        layout: {
          background: { type: ColorType.Solid, color: "#111827" },
          textColor: "#94a3b8",
        },
        grid: {
          vertLines: { color: "#1e293b" },
          horzLines: { color: "#1e293b" },
        },
        crosshair: { mode: 1 },
        timeScale: { borderColor: "#1e293b", timeVisible: true },
        rightPriceScale: { borderColor: "#1e293b" },
      });

      // K线
      const candles = chart.addSeries(CandlestickSeries, {
        upColor: "#10b981", downColor: "#ef4444",
        borderVisible: false,
        wickUpColor: "#10b981", wickDownColor: "#ef4444",
      });
      candles.setData(bars.map((b) => ({
        time: Math.floor(b.t / 1000) as any,
        open: b.o, high: b.h, low: b.l, close: b.c,
      })));

      const closes = bars.map((b) => b.c);

      // EMA21 — 紫色（策略核心线）
      const ema21Arr = computeEMAArr(closes, 21);
      const ema21Line = chart.addSeries(LineSeries, {
        color: "#a78bfa", lineWidth: 2,
        priceLineVisible: false, lastValueVisible: true,
        title: "EMA21",
      });
      ema21Line.setData(bars.map((b, i) => ({
        time: Math.floor(b.t / 1000) as any,
        value: +ema21Arr[i].toFixed(2),
      })));

      // MA50 — 蓝色
      if (ma50 !== null) {
        const ma50Line = chart.addSeries(LineSeries, {
          color: "#3b82f6", lineWidth: 1,
          priceLineVisible: false, lastValueVisible: false, title: "MA50",
        });
        ma50Line.setData(bars.slice(49).map((b, i) => {
          const avg = closes.slice(i, i + 50).reduce((a, c) => a + c, 0) / 50;
          return { time: Math.floor(b.t / 1000) as any, value: +avg.toFixed(2) };
        }));
      }

      // MA200 — 橙色
      if (ma200 !== null) {
        const ma200Line = chart.addSeries(LineSeries, {
          color: "#f59e0b", lineWidth: 1,
          priceLineVisible: false, lastValueVisible: false, title: "MA200",
        });
        ma200Line.setData(bars.slice(199).map((b, i) => {
          const avg = closes.slice(i, i + 200).reduce((a, c) => a + c, 0) / 200;
          return { time: Math.floor(b.t / 1000) as any, value: +avg.toFixed(2) };
        }));
      }

      chart.timeScale().fitContent();

      const ro = new ResizeObserver(() => {
        if (ref.current) chart.resize(ref.current.clientWidth, 340);
      });
      ro.observe(ref.current!);
      return () => ro.disconnect();
    })();

    return () => chart?.remove();
  }, [bars, ma50, ma200]);

  // 策略颜色映射（Tailwind → CSS）
  const strategyBorderColor: Record<string, string> = {
    "text-blue-400": "#60a5fa",
    "text-emerald-400": "#34d399",
    "text-teal-400": "#2dd4bf",
    "text-yellow-400": "#facc15",
    "text-orange-400": "#fb923c",
    "text-purple-400": "#c084fc",
    "text-red-400": "#f87171",
    "text-slate-500": "#64748b",
  };
  const accentColor = strategyBorderColor[strategy.color] ?? "#94a3b8";

  return (
    <div>
      {/* 图例 */}
      <div className="flex items-center gap-4 mb-3 text-xs text-slate-500 flex-wrap">
        <span><span className="inline-block w-3 h-0.5 bg-violet-400 mr-1 align-middle" />EMA21</span>
        <span><span className="inline-block w-3 h-0.5 bg-blue-400 mr-1 align-middle" />MA50</span>
        <span><span className="inline-block w-3 h-0.5 bg-amber-400 mr-1 align-middle" />MA200</span>
      </div>

      {/* 策略标注 banner */}
      <div
        className="mb-2 px-3 py-2 rounded-md border-l-4 text-xs"
        style={{ borderColor: accentColor, background: `${accentColor}12` }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold" style={{ color: accentColor }}>{strategy.label}</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">{strategy.rule}</span>
        </div>
        <p className="text-slate-400 mt-1">{strategy.analysis}</p>
        <p className="mt-1 font-medium" style={{ color: accentColor }}>💡 {strategy.suggestion}</p>
      </div>

      {/* K线图 */}
      <div ref={ref} />

      {/* EMA21 状态说明 */}
      <div className="mt-2 flex gap-4 text-xs text-slate-600">
        <span>20天趋势
          <span className={strategy.trend20Strong ? "text-emerald-400 ml-1" : "text-red-400 ml-1"}>
            {strategy.trend20Strong ? "↑ 强" : "↓ 弱"}
          </span>
        </span>
        <span>60天趋势
          <span className={strategy.trend60Strong ? "text-emerald-400 ml-1" : "text-red-400 ml-1"}>
            {strategy.trend60Strong ? "↑ 强" : "↓ 弱"}
          </span>
        </span>
        <span>EMA21偏离
          <span className={Math.abs(strategy.ema21Dist) > 8 ? "text-yellow-400 ml-1" : "text-slate-400 ml-1"}>
            {strategy.ema21Dist > 0 ? "+" : ""}{strategy.ema21Dist}%
          </span>
        </span>
      </div>
    </div>
  );
}
