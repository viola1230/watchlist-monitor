import { Bar, computeDistributionDays } from "@/lib/polygon";

interface Props {
  spyBars: Bar[];
  spyChg: number;
  qqqChg: number;
  spyClose: number;
  qqqClose: number;
  smhChg: number;
  smhClose: number;
  tnxClose: number;   // e.g. 4.451 means 4.451%
  tnxChgBp: number;  // change in basis points
}

const DIST_DAY_TOOLTIP = `分布日（Distribution Day）= 大盘放量下跌 ≥ 0.2%\n表示机构在主动出货，25个交易日内：\n\n0–2 个：市场健康，可积极做多\n3–4 个：开始谨慎，减少新仓\n5 个：警戒线，控制仓位，不轻易追高\n7+个：大概率进入调整，考虑防守`;

export function MarketBar({ spyBars, spyChg, qqqChg, spyClose, qqqClose, smhChg, smhClose, tnxClose, tnxChgBp }: Props) {
  const distDays = computeDistributionDays(spyBars);

  const mktLabel =
    distDays >= 5 ? "⚠️ 分布日过多 — 警戒" :
    distDays >= 3 ? "🟡 上涨趋势受压" :
                   "🟢 确认上涨趋势";

  const barColor =
    distDays >= 5 ? "border-red-500/30 bg-red-500/5" :
    distDays >= 3 ? "border-amber-500/30 bg-amber-500/5" :
                   "border-emerald-500/30 bg-emerald-500/5";

  const distColor =
    distDays >= 5 ? "text-red-400 font-bold" :
    distDays >= 3 ? "text-amber-400" : "text-emerald-400";

  const fmtChg = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
  const chgColor = (v: number) => v >= 0 ? "text-emerald-400" : "text-red-400";

  // 国债收益率颜色：上升 = 偏红（对股市有压力），下降 = 偏绿
  const tnxColor = tnxChgBp > 5 ? "text-red-400" : tnxChgBp < -5 ? "text-emerald-400" : "text-slate-300";
  const tnxBpStr = tnxChgBp === 0 ? "–" : `${tnxChgBp > 0 ? "+" : ""}${tnxChgBp}bp`;

  return (
    <div className={`card border ${barColor} p-4`}>
      {/* 第一行：状态 + 分布日 */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 uppercase tracking-wider">大盘</span>
          <span className="font-semibold text-slate-200">{mktLabel}</span>
        </div>

        {/* 分布日 — hover tooltip */}
        <div className="relative group/dist text-sm cursor-help">
          <span className="text-slate-500 mr-1">分布日</span>
          <span className={distColor}>{distDays}</span>
          <span className="text-slate-600"> / 5</span>
          <span className="text-slate-600 ml-1 text-xs">ⓘ</span>

          <div className="absolute bottom-full right-0 mb-2 w-72 hidden group-hover/dist:block z-50">
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 shadow-xl">
              <p className="text-xs font-semibold text-slate-200 mb-2">分布日（Distribution Day）</p>
              <p className="text-xs text-slate-400 mb-2">
                大盘<span className="text-white">放量下跌 ≥ 0.2%</span> 即为1个分布日，
                代表机构主动出货。统计过去 25 个交易日累计次数。
              </p>
              <div className="space-y-1">
                {[
                  { range: "0–2 个", label: "市场健康", color: "text-emerald-400", dot: "bg-emerald-400" },
                  { range: "3–4 个", label: "开始谨慎，减少新仓", color: "text-amber-400", dot: "bg-amber-400" },
                  { range: "5 个",   label: "警戒线，控制仓位", color: "text-orange-400", dot: "bg-orange-400" },
                  { range: "7+ 个",  label: "大概率调整，考虑防守", color: "text-red-400", dot: "bg-red-400" },
                ].map(({ range, label, color, dot }) => (
                  <div key={range} className="flex items-center gap-2 text-xs">
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dot}`} />
                    <span className={`w-14 flex-shrink-0 ${color}`}>{range}</span>
                    <span className="text-slate-400">{label}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-600 mt-2 border-t border-slate-700 pt-2">
                当前：<span className={distColor}>{distDays} 个</span>
                {distDays >= 5 ? " — 建议控制仓位，不追高" :
                 distDays >= 3 ? " — 可持仓观察，减少新仓" :
                 " — 环境健康，可正常操作"}
              </p>
            </div>
            <div className="absolute right-3 top-full w-2 h-2 bg-slate-800 border-r border-b border-slate-700 rotate-45 -mt-1" />
          </div>
        </div>
      </div>

      {/* 第二行：4个指数 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <IndexTile label="SPY" close={spyClose} chg={spyChg} fmtChg={fmtChg} chgColor={chgColor} prefix="$" />
        <IndexTile label="QQQ" close={qqqClose} chg={qqqChg} fmtChg={fmtChg} chgColor={chgColor} prefix="$" />
        <IndexTile label="SMH" close={smhClose} chg={smhChg} fmtChg={fmtChg} chgColor={chgColor} prefix="$"
          note="费城半导体" />
        {/* 十年国债 */}
        <div className="bg-slate-800/40 rounded-lg px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">10Y 美债</span>
            <span className="text-xs text-slate-600">yield</span>
          </div>
          <div className="text-base font-semibold text-white mt-0.5">
            {tnxClose > 0 ? `${tnxClose.toFixed(3)}%` : "—"}
          </div>
          <div className={`text-xs ${tnxColor}`}>
            {tnxChgBp !== 0 ? tnxBpStr : "–"}
            {tnxChgBp > 5 && <span className="text-slate-500 ml-1">↑压力</span>}
            {tnxChgBp < -5 && <span className="text-slate-500 ml-1">↓宽松</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function IndexTile({ label, close, chg, fmtChg, chgColor, prefix = "", note }: {
  label: string; close: number; chg: number;
  fmtChg: (v: number) => string; chgColor: (v: number) => string;
  prefix?: string; note?: string;
}) {
  return (
    <div className="bg-slate-800/40 rounded-lg px-3 py-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500">{label}</span>
        {note && <span className="text-xs text-slate-600">{note}</span>}
      </div>
      <div className="text-base font-semibold text-white mt-0.5">{prefix}{close}</div>
      <div className={`text-xs ${chgColor(chg)}`}>{fmtChg(chg)}</div>
    </div>
  );
}
