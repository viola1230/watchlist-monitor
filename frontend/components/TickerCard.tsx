import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import type { TickerSnapshot } from "@/lib/analyze";
import type { NewsItem } from "@/lib/polygon";
import type { CompositeScore } from "@/lib/composite";
import type { OptionsSnapshot } from "@/lib/options";
import { sentimentLabel, sentimentColor, sentimentEmoji } from "@/lib/sentiment";
import { PATTERN_COLOR, QUALITY_COLOR } from "@/lib/patterns";

const trendConfig = {
  STRONG:  { label: "强势", variant: "green"  as const },
  HEALTHY: { label: "健康", variant: "blue"   as const },
  WEAK:    { label: "偏弱", variant: "yellow" as const },
  BROKEN:  { label: "破位", variant: "red"    as const },
};
const priorityLabel = { high: "优先", medium: "观察", low: "谨慎", avoid: "规避" };
const priorityVariant = { high: "green", medium: "blue", low: "yellow", avoid: "red" } as const;

interface Props {
  snap: TickerSnapshot;
  news: NewsItem[];
  holding?: { entryPrice?: number; targetPrice?: number; stopLoss?: number; thesis?: string; market?: string };
  marketBadge?: string;
  composite?: CompositeScore;
  sentimentScore?: number | null;
  options?: OptionsSnapshot | null;
}

export function TickerCard({ snap, news, holding, marketBadge, composite, sentimentScore, options }: Props) {
  const trend = trendConfig[snap.trendStatus];
  const { strategy } = snap;
  const isUp = snap.changePct >= 0;
  const volAlert = snap.volumeRatio && snap.volumeRatio >= 2;

  return (
    <Link href={`/ticker/${snap.ticker}`} className="block">
      <div className="card p-5 hover:border-slate-600 transition-all cursor-pointer group">

        {/* ── Header ── */}
        <div className="flex items-start justify-between mb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              {marketBadge && <span className="text-base">{marketBadge}</span>}
              <span className="text-lg font-bold text-white group-hover:text-blue-400 transition-colors">
                {snap.ticker}
              </span>
              <Badge variant={trend.variant}>{trend.label}</Badge>
              {volAlert && <Badge variant="yellow">⚡ {snap.volumeRatio!.toFixed(1)}x</Badge>}
              {snap.pattern.found && (
                <span className={`text-xs font-semibold ${PATTERN_COLOR[snap.pattern.type]}`}>
                  {snap.pattern.label}
                  {snap.pattern.quality && <span className={`ml-0.5 ${QUALITY_COLOR[snap.pattern.quality]}`}>{snap.pattern.quality}</span>}
                </span>
              )}
            </div>
            {holding?.thesis && <p className="text-xs text-slate-500 mt-0.5">{holding.thesis}</p>}
          </div>

          {/* 综合评分 */}
          {composite && (
            <div className="text-right">
              <div className={`text-2xl font-bold ${composite.gradeColor}`}>{composite.total}</div>
              <div className={`text-xs font-semibold ${composite.gradeColor}`}>{composite.grade}</div>
            </div>
          )}
        </div>

        {/* ── 价格行 ── */}
        <div className="flex items-baseline gap-3 mb-3">
          <span className="text-xl font-semibold text-white">${snap.close}</span>
          <span className={`text-sm font-medium ${isUp ? "text-emerald-400" : "text-red-400"}`}>
            {isUp ? "+" : ""}{snap.changePct.toFixed(2)}%
          </span>
          {composite && (
            <span className="text-xs text-slate-500 ml-auto">{composite.signal}</span>
          )}
        </div>

        {/* ── 策略标注 ── */}
        <div className="relative group/strat mb-3">
          <div className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md ${strategy.bgColor} w-fit cursor-help`}>
            <span className={`text-xs font-semibold ${strategy.color}`}>{strategy.label}</span>
            <span className="text-slate-600 text-xs">·</span>
            <span className="text-xs text-slate-400 truncate max-w-[160px]">{strategy.rule}</span>
            <Badge variant={priorityVariant[strategy.priority]}>{priorityLabel[strategy.priority]}</Badge>
          </div>
          <div className="absolute left-0 top-full mt-1.5 w-72 hidden group-hover/strat:block z-50 pointer-events-none">
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 shadow-xl">
              <div className="flex items-center gap-2 mb-2">
                <span className={`text-sm font-bold ${strategy.color}`}>{strategy.label}</span>
                <Badge variant={priorityVariant[strategy.priority]}>{priorityLabel[strategy.priority]}</Badge>
              </div>
              <p className="text-xs text-slate-500 mb-2">{strategy.rule}</p>
              <p className="text-xs text-slate-300 mb-1">{strategy.analysis}</p>
              <p className={`text-xs font-medium ${strategy.color}`}>💡 {strategy.suggestion}</p>
              <div className="mt-2 pt-2 border-t border-slate-700 flex gap-4 text-xs text-slate-500">
                <span>20天 <span className={strategy.trend20Strong ? "text-emerald-400" : "text-red-400"}>{strategy.trend20Strong ? "强" : "弱"}</span></span>
                <span>60天 <span className={strategy.trend60Strong ? "text-emerald-400" : "text-red-400"}>{strategy.trend60Strong ? "强" : "弱"}</span></span>
                <span>EMA21 <span className={Math.abs(strategy.ema21Dist) > 8 ? "text-yellow-400" : "text-slate-300"}>{strategy.ema21Dist > 0 ? "+" : ""}{strategy.ema21Dist}%</span></span>
              </div>
            </div>
          </div>
        </div>

        {/* ── 情绪 + 期权 信号行 ── */}
        <div className="flex gap-3 mb-3 text-xs">
          {sentimentScore !== null && sentimentScore !== undefined && (
            <div className="flex items-center gap-1 bg-slate-800/50 rounded px-2 py-1">
              <span className="text-slate-500">情绪</span>
              <span>{sentimentEmoji(sentimentScore)}</span>
              <span className={sentimentColor(sentimentScore)}>{sentimentLabel(sentimentScore)}</span>
            </div>
          )}
          {options?.putCallVolumeRatio !== null && options?.putCallVolumeRatio !== undefined && (
            <div className="flex items-center gap-1 bg-slate-800/50 rounded px-2 py-1">
              <span className="text-slate-500">P/C</span>
              <span className={
                options.putCallVolumeRatio < 0.7 ? "text-emerald-400" :
                options.putCallVolumeRatio > 1.3 ? "text-red-400" : "text-slate-300"
              }>{options.putCallVolumeRatio.toFixed(2)}</span>
            </div>
          )}
          {options?.atmIV !== null && options?.atmIV !== undefined && (
            <div className="flex items-center gap-1 bg-slate-800/50 rounded px-2 py-1">
              <span className="text-slate-500">IV</span>
              <span className={options.atmIV > 60 ? "text-red-400" : options.atmIV > 40 ? "text-yellow-400" : "text-slate-300"}>
                {options.atmIV}%
              </span>
            </div>
          )}
          {composite && (
            <div className="ml-auto relative group/score">
              <div className="flex items-center gap-1 bg-slate-800/50 rounded px-2 py-1 cursor-help">
                <span className="text-slate-500">评分拆解</span>
                <span className="text-slate-600">ⓘ</span>
              </div>
              <div className="absolute right-0 top-full mt-1.5 w-64 hidden group-hover/score:block z-50 pointer-events-none">
                <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 shadow-xl text-xs space-y-1.5">
                  <ScoreRow label="RS评分"   val={composite.breakdown.rs}       max={30} />
                  <ScoreRow label="趋势状态" val={composite.breakdown.trend}    max={20} />
                  <ScoreRow label="策略阶段" val={composite.breakdown.strategy} max={20} />
                  <ScoreRow label="新闻情绪" val={composite.breakdown.sentiment} max={15} />
                  <ScoreRow label="期权信号" val={composite.breakdown.options}  max={10} />
                  <ScoreRow label="量比"     val={composite.breakdown.volume}   max={5}  />
                  <div className="border-t border-slate-700 pt-1.5 flex justify-between text-slate-500">
                    <span>大盘系数 ×{composite.marketFactor.toFixed(1)}</span>
                    <span className={`font-bold ${composite.gradeColor}`}>合计 {composite.total}/100</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── 指标格 ── */}
        <div className="grid grid-cols-3 gap-2 mb-3 text-xs">
          <Metric label="RS评分" value={snap.rsRating?.toString() ?? "—"} highlight={!!snap.rsRating && snap.rsRating >= 80} />
          <Metric label="距52周高" value={`${snap.pctFrom52High.toFixed(1)}%`} highlight={snap.pctFrom52High > -5} />
          <Metric label="EMA21" value={snap.ema21 ? `$${snap.ema21}` : "—"}
            sub={snap.ema21 ? (snap.close > snap.ema21 ? "↑" : "↓") : ""}
            highlight={!!snap.ema21 && snap.close > snap.ema21} />
          <Metric label="MA50"  value={snap.ma50  ? `$${snap.ma50}`  : "—"} sub={snap.ma50  ? (snap.close > snap.ma50  ? "↑" : "↓") : ""} />
          <Metric label="MA200" value={snap.ma200 ? `$${snap.ma200}` : "—"} sub={snap.ma200 ? (snap.close > snap.ma200 ? "↑" : "↓") : ""} />
          <Metric label="量比" value={snap.volumeRatio ? `${snap.volumeRatio.toFixed(1)}x` : "—"} highlight={!!volAlert} />
        </div>

        <MaBar close={snap.close} ema21={snap.ema21} ma50={snap.ma50} ma200={snap.ma200} w52h={snap.week52High} w52l={snap.week52Low} />

        {news[0] && (
          <div className="mt-3 pt-3 border-t border-slate-800">
            <p className="text-xs text-slate-500 truncate">📰 {news[0].title}</p>
          </div>
        )}
      </div>
    </Link>
  );
}

function Metric({ label, value, sub, highlight }: { label: string; value: string; sub?: string; highlight?: boolean }) {
  return (
    <div className="bg-slate-800/50 rounded p-2">
      <div className="text-slate-500 text-[10px] mb-0.5">{label}</div>
      <div className={`font-medium text-xs ${highlight ? "text-emerald-400" : "text-slate-200"}`}>
        {value} {sub && <span className="text-slate-500">{sub}</span>}
      </div>
    </div>
  );
}

function MaBar({ close, ema21, ma50, ma200, w52h, w52l }: {
  close: number; ema21: number | null; ma50: number | null; ma200: number | null;
  w52h: number; w52l: number;
}) {
  const range = w52h - w52l;
  if (range <= 0) return null;
  const pct = (v: number) => Math.min(98, Math.max(2, ((v - w52l) / range) * 100));
  return (
    <div className="relative h-1.5 bg-slate-800 rounded-full mt-1">
      {ma200 && <div className="absolute top-0 bottom-0 w-0.5 bg-amber-500/60" style={{ left: `${pct(ma200)}%` }} />}
      {ma50  && <div className="absolute top-0 bottom-0 w-0.5 bg-blue-400/80"  style={{ left: `${pct(ma50)}%`  }} />}
      {ema21 && <div className="absolute top-0 bottom-0 w-0.5 bg-violet-400"   style={{ left: `${pct(ema21)}%` }} />}
      <div className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white border border-slate-900"
        style={{ left: `${pct(close)}%` }} />
    </div>
  );
}

function ScoreRow({ label, val, max }: { label: string; val: number; max: number }) {
  const pct = Math.round((val / max) * 100);
  return (
    <div className="flex items-center gap-2">
      <span className="text-slate-400 w-16 flex-shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
        <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-slate-300 w-10 text-right">{val}/{max}</span>
    </div>
  );
}
