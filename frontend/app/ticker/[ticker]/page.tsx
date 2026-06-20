import Link from "next/link";
import { getBars, getTickerDetail, type NewsItem } from "@/lib/polygon";
import { analyzeticker } from "@/lib/analyze";
import { fetchOptions } from "@/lib/options";
import { getInsiderSummary } from "@/lib/insider";
import { computeComposite } from "@/lib/composite";
import { generateAlerts, alertBadgeColor } from "@/lib/alerts";
import { sentimentLabel, sentimentColor, sentimentEmoji } from "@/lib/sentiment";
import { PATTERN_COLOR, QUALITY_COLOR } from "@/lib/patterns";
import { Badge } from "@/components/ui/Badge";
import { MiniChart } from "@/components/MiniChart";

export const revalidate = 300;

const trendConfig = {
  STRONG:  { label: "强势", variant: "green"  as const },
  HEALTHY: { label: "健康", variant: "blue"   as const },
  WEAK:    { label: "偏弱", variant: "yellow" as const },
  BROKEN:  { label: "破位", variant: "red"    as const },
};

async function fetchNews(ticker: string): Promise<NewsItem[]> {
  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey) return [];
  const url = new URL("https://newsapi.org/v2/everything");
  url.searchParams.set("q", ticker.replace(/\.(T|KS|SZ|SS)$/, ""));
  url.searchParams.set("language", "en");
  url.searchParams.set("sortBy", "publishedAt");
  url.searchParams.set("pageSize", "10");
  url.searchParams.set("apiKey", apiKey);
  try {
    const res = await fetch(url.toString(), { next: { revalidate: 900 } });
    const data = await res.json();
    return (data.articles ?? [])
      .filter((a: any) => a.title && !a.title.includes("[Removed]"))
      .map((a: any, i: number) => ({
        id: String(i), title: a.title, article_url: a.url,
        published_utc: a.publishedAt, publisher: { name: a.source?.name ?? "" },
      }));
  } catch { return []; }
}

async function fetchSentimentScore(ticker: string): Promise<number | null> {
  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey || ticker.match(/\.(T|KS|SZ|SS)$/)) return null;
  try {
    const url = new URL("https://newsapi.org/v2/everything");
    url.searchParams.set("q", ticker);
    url.searchParams.set("language", "en");
    url.searchParams.set("sortBy", "publishedAt");
    url.searchParams.set("from", new Date(Date.now() - 86400000 * 3).toISOString().split("T")[0]);
    url.searchParams.set("pageSize", "20");
    url.searchParams.set("apiKey", apiKey);
    const res = await fetch(url.toString(), { next: { revalidate: 3600 } });
    const data = await res.json();
    const articles = (data.articles ?? []).filter((a: any) => a.title && !a.title.includes("[Removed]"));
    if (!articles.length) return null;
    const POS = ["beat","beats","surge","soar","rally","record","upgrade","outperform","growth","bullish","buyback","raise","guidance","accelerate"];
    const NEG = ["miss","misses","crash","plunge","downgrade","underperform","loss","layoff","lawsuit","investigation","recall","default","bearish","weak","decline","cut"];
    const scores = articles.map((a: any) => {
      const t = `${a.title ?? ""} ${a.description ?? ""}`.toLowerCase();
      let s = 0;
      for (const w of POS) if (t.includes(w)) s++;
      for (const w of NEG) if (t.includes(w)) s--;
      return s;
    });
    const total = scores.reduce((a: number, b: number) => a + b, 0);
    const maxP = Math.max(...scores.map(Math.abs), 1) * articles.length;
    return Math.max(-1, Math.min(1, total / maxP));
  } catch { return null; }
}

export default async function TickerPage({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = await params;
  const sym = ticker.toUpperCase();

  const [bars, spyBars, news, detail, options, insider, sentimentScore] = await Promise.all([
    getBars(sym, 300),
    getBars("SPY", 300),
    fetchNews(sym),
    getTickerDetail(sym),
    fetchOptions(sym),
    getInsiderSummary(sym),
    fetchSentimentScore(sym),
  ]);

  if (!bars.length) {
    return (
      <main className="p-6 max-w-4xl mx-auto">
        <Link href="/" className="text-blue-400 text-sm hover:underline">← 返回</Link>
        <p className="mt-8 text-slate-500">找不到 {sym} 的行情数据</p>
      </main>
    );
  }

  const snap = analyzeticker(sym, bars, spyBars);
  const composite = computeComposite(snap, sentimentScore, options, spyBars);
  const alerts = generateAlerts(snap, composite, options, snap.pattern, insider, sentimentScore, spyBars);
  const trend = trendConfig[snap.trendStatus];
  const isUp = snap.changePct >= 0;

  return (
    <main className="min-h-screen p-6 max-w-5xl mx-auto">
      <Link href="/" className="text-slate-500 text-sm hover:text-blue-400 transition-colors">← 返回列表</Link>

      {/* Header */}
      <div className="flex items-start justify-between mt-4 mb-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl font-bold text-white">{sym}</h1>
            <Badge variant={trend.variant}>{trend.label}</Badge>
            {snap.pattern.found && (
              <span className={`text-sm font-semibold px-2 py-0.5 rounded ${PATTERN_COLOR[snap.pattern.type]} bg-slate-800`}>
                {snap.pattern.label}
                {snap.pattern.quality && (
                  <span className={`ml-1 ${QUALITY_COLOR[snap.pattern.quality]}`}>{snap.pattern.quality}</span>
                )}
              </span>
            )}
          </div>
          {detail?.name && <p className="text-slate-400 mt-1">{detail.name}</p>}
        </div>
        <div className="text-right">
          <div className="text-3xl font-bold text-white">${snap.close}</div>
          <div className={`text-lg font-medium ${isUp ? "text-emerald-400" : "text-red-400"}`}>
            {isUp ? "+" : ""}{snap.changePct.toFixed(2)}%
          </div>
          <div className={`text-sm font-bold ${composite.gradeColor}`}>
            综合 {composite.total}/100 · {composite.grade}
          </div>
        </div>
      </div>

      {/* 预警栏 */}
      {alerts.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {alerts.map((a, i) => (
            <div key={i} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${alertBadgeColor(a.priority)}`}>
              <span>{a.emoji}</span>
              <span>[{a.priority}]</span>
              <span>{a.title}</span>
            </div>
          ))}
        </div>
      )}

      {/* K线图 */}
      <div className="card p-4 mb-4">
        <MiniChart bars={snap.bars} ma50={snap.ma50} ma200={snap.ma200} strategy={snap.strategy} />
      </div>

      {/* 形态识别卡 */}
      {snap.pattern.found && (
        <div className={`card p-4 mb-4 border-l-4`} style={{ borderColor: snap.pattern.type === "vcp" ? "#a78bfa" : snap.pattern.type === "cup_with_handle" ? "#60a5fa" : snap.pattern.type === "flat_base" ? "#2dd4bf" : "#fbbf24" }}>
          <div className="flex items-center gap-3 mb-1">
            <span className={`font-bold ${PATTERN_COLOR[snap.pattern.type]}`}>{snap.pattern.label}</span>
            {snap.pattern.quality && <span className={`text-sm font-semibold ${QUALITY_COLOR[snap.pattern.quality]}`}>质量 {snap.pattern.quality}</span>}
            {snap.pattern.pivot && (
              <span className="ml-auto text-sm font-semibold text-emerald-400">买点 ${snap.pattern.pivot}</span>
            )}
          </div>
          <p className="text-xs text-slate-400 mb-1">{snap.pattern.description}</p>
          <p className="text-xs text-slate-500">{snap.pattern.details}</p>
          {snap.pattern.pivotLabel && (
            <div className="mt-2 text-xs text-emerald-400 font-medium">💡 {snap.pattern.pivotLabel}</div>
          )}
        </div>
      )}

      {/* 指标 + 情绪 + 期权 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard label="RS 评分" value={snap.rsRating?.toString() ?? "—"} note="相对强度 0-99" highlight={!!snap.rsRating && snap.rsRating >= 80} />
        <StatCard label="EMA21偏离" value={`${snap.strategy.ema21Dist > 0 ? "+" : ""}${snap.strategy.ema21Dist}%`} note={snap.strategy.label} highlight={Math.abs(snap.strategy.ema21Dist) <= 5} />
        <StatCard label="量比" value={snap.volumeRatio ? `${snap.volumeRatio.toFixed(1)}x` : "—"} note={`今日 ${(snap.volume / 1_000_000).toFixed(1)}M`} highlight={!!snap.volumeRatio && snap.volumeRatio >= 2} />
        <StatCard label="距52周高" value={`${snap.pctFrom52High.toFixed(1)}%`} note={`高 $${snap.week52High}`} />
        <StatCard label="情绪" value={sentimentScore !== null ? sentimentLabel(sentimentScore) : "—"}
          note={sentimentScore !== null ? `${sentimentEmoji(sentimentScore)} 分值 ${sentimentScore.toFixed(2)}` : "暂无数据"}
          highlight={sentimentScore !== null && sentimentScore >= 0.1} customColor={sentimentScore !== null ? sentimentColor(sentimentScore) : undefined} />
        <StatCard label="Put/Call" value={options?.putCallVolumeRatio?.toFixed(2) ?? "—"}
          note={options?.putCallVolumeRatio ? (options.putCallVolumeRatio < 0.8 ? "看涨情绪" : options.putCallVolumeRatio > 1.3 ? "看跌情绪" : "中性") : "无期权数据"}
          highlight={!!options?.putCallVolumeRatio && options.putCallVolumeRatio < 0.8} />
        <StatCard label="ATM IV" value={options?.atmIV ? `${options.atmIV}%` : "—"} note={options?.ivLabel ?? ""} />
        <StatCard label="内部人" value={insider?.signal === "bullish" ? "净买入" : insider?.signal === "bearish" ? "净卖出" : "中性"}
          note={`大额买入 ${insider?.bigBuys.length ?? 0} 笔`}
          highlight={insider?.signal === "bullish"} />
      </div>

      {/* 内部人交易 */}
      {insider && insider.trades.length > 0 && (
        <div className="card p-4 mb-4">
          <h2 className="text-slate-300 font-semibold mb-3">内部人交易（近90天）</h2>
          <div className="space-y-2">
            {insider.trades.slice(0, 8).map((t, i) => (
              <div key={i} className="flex items-center gap-3 text-sm border-b border-slate-800 pb-2 last:border-0">
                <span className={t.transactionType === "buy" ? "text-emerald-400 font-bold w-10" : "text-red-400 font-bold w-10"}>
                  {t.transactionType === "buy" ? "买入" : "卖出"}
                </span>
                <span className="text-slate-300 flex-1">{t.filerName}</span>
                <span className="text-slate-500 text-xs">{t.title}</span>
                {t.totalValue && (
                  <span className={t.transactionType === "buy" ? "text-emerald-400" : "text-red-400"}>
                    ${(t.totalValue / 1000).toFixed(0)}K
                  </span>
                )}
                <span className="text-slate-600 text-xs">{t.date}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 新闻 */}
      <div className="card p-4">
        <h2 className="text-slate-300 font-semibold mb-3">最新消息</h2>
        {!news.length ? <p className="text-slate-600 text-sm">暂无新闻</p> : (
          <div className="space-y-3">
            {news.map((item) => (
              <a key={item.id} href={item.article_url} target="_blank" rel="noopener noreferrer" className="block group">
                <p className="text-sm text-slate-200 group-hover:text-blue-400 transition-colors leading-snug">{item.title}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs text-slate-600">{item.publisher.name}</span>
                  <span className="text-xs text-slate-700">·</span>
                  <span className="text-xs text-slate-600">{new Date(item.published_utc).toLocaleDateString("zh-CN")}</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function StatCard({ label, value, note, highlight, customColor }: {
  label: string; value: string; note?: string; highlight?: boolean; customColor?: string;
}) {
  return (
    <div className="card p-3">
      <div className="text-xs text-slate-500 mb-1">{label}</div>
      <div className={`text-lg font-semibold ${customColor ?? (highlight ? "text-emerald-400" : "text-white")}`}>{value}</div>
      {note && <div className="text-xs text-slate-600 mt-0.5">{note}</div>}
    </div>
  );
}
