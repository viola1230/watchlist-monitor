import { getBars } from "@/lib/polygon";
import { analyzeticker } from "@/lib/analyze";
import { readWatchlist } from "@/lib/watchlist";
import { fetchOptions, type OptionsSnapshot } from "@/lib/options";
import { computeComposite, type CompositeScore } from "@/lib/composite";
import { TickerCard } from "@/components/TickerCard";
import { MarketBar } from "@/components/MarketBar";
import { AddTickerForm } from "@/components/AddTickerForm";
import type { NewsItem } from "@/lib/polygon";

export const revalidate = 300;

async function fetchNews(ticker: string): Promise<NewsItem[]> {
  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey) return [];
  const from = new Date(Date.now() - 86400000).toISOString().split("T")[0];
  const url = new URL("https://newsapi.org/v2/everything");
  url.searchParams.set("q", ticker.replace(/\.(T|KS|SZ|SS)$/, ""));
  url.searchParams.set("language", "en");
  url.searchParams.set("sortBy", "publishedAt");
  url.searchParams.set("from", from);
  url.searchParams.set("pageSize", "3");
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

async function fetchSentiment(ticker: string): Promise<number | null> {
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
    const POSITIVE = ["beat","beats","surge","soar","rally","record","upgrade","outperform","growth","bullish","buyback","dividend","raise","guidance","accelerate"];
    const NEGATIVE = ["miss","misses","crash","plunge","downgrade","underperform","loss","layoff","lawsuit","investigation","recall","default","bearish","weak","decline","cut"];
    const scores = articles.map((a: any) => {
      const t = `${a.title ?? ""} ${a.description ?? ""}`.toLowerCase();
      let s = 0;
      for (const w of POSITIVE) if (t.includes(w)) s += 1;
      for (const w of NEGATIVE) if (t.includes(w)) s -= 1;
      return s;
    });
    const total = scores.reduce((a: number, b: number) => a + b, 0);
    const maxP = Math.max(...scores.map(Math.abs), 1) * articles.length;
    return Math.max(-1, Math.min(1, total / maxP));
  } catch { return null; }
}

async function loadAllData() {
  const wl = readWatchlist();
  const allTickers = wl.groups.flatMap((g) => g.holdings.map((h) => h.ticker));
  const holdingMap = Object.fromEntries(wl.groups.flatMap((g) => g.holdings.map((h) => [h.ticker, h])));
  const usTickers = allTickers.filter((t) => !t.match(/\.(T|KS|SZ|SS)$/));

  // 并发拉所有数据
  const [barResults, optionResults, sentimentResults, newsResults] = await Promise.all([
    Promise.allSettled([...new Set([...allTickers, "SPY", "QQQ", "SMH"])].map((t) =>
      getBars(t, 300).then((bars) => ({ ticker: t, bars }))
    )),
    Promise.allSettled(usTickers.map((t) =>
      fetchOptions(t).then((opt) => ({ ticker: t, opt }))
    )),
    Promise.allSettled(usTickers.map((t) =>
      fetchSentiment(t).then((score) => ({ ticker: t, score }))
    )),
    Promise.allSettled(allTickers.map((t) =>
      fetchNews(t).then((news) => ({ ticker: t, news }))
    )),
  ]);

  const barsMap: Record<string, Awaited<ReturnType<typeof getBars>>> = {};
  for (const r of barResults) if (r.status === "fulfilled") barsMap[r.value.ticker] = r.value.bars;

  const optMap: Record<string, OptionsSnapshot> = {};
  for (const r of optionResults) if (r.status === "fulfilled") optMap[r.value.ticker] = r.value.opt;

  const sentMap: Record<string, number | null> = {};
  for (const r of sentimentResults) if (r.status === "fulfilled") sentMap[r.value.ticker] = r.value.score;

  const newsMap: Record<string, NewsItem[]> = {};
  for (const r of newsResults) if (r.status === "fulfilled") newsMap[r.value.ticker] = r.value.news;

  const spyBars = barsMap["SPY"] ?? [];
  const qqqBars = barsMap["QQQ"] ?? [];
  const smhBars = barsMap["SMH"] ?? [];
  const spyChg = spyBars.length >= 2 ? ((spyBars.at(-1)!.c - spyBars.at(-2)!.c) / spyBars.at(-2)!.c) * 100 : 0;
  const qqqChg = qqqBars.length >= 2 ? ((qqqBars.at(-1)!.c - qqqBars.at(-2)!.c) / qqqBars.at(-2)!.c) * 100 : 0;
  const smhChg = smhBars.length >= 2 ? ((smhBars.at(-1)!.c - smhBars.at(-2)!.c) / smhBars.at(-2)!.c) * 100 : 0;

  // 十年国债收益率（^TNX）
  const tnxData = await fetchTNX();

  const snapshotMap: Record<string, ReturnType<typeof analyzeticker>> = {};
  const compositeMap: Record<string, CompositeScore> = {};

  for (const ticker of allTickers) {
    const bars = barsMap[ticker];
    if (bars && bars.length >= 10) {
      const snap = analyzeticker(ticker, bars, spyBars);
      snapshotMap[ticker] = snap;
      compositeMap[ticker] = computeComposite(
        snap, sentMap[ticker] ?? null, optMap[ticker] ?? null, spyBars
      );
    }
  }

  return { wl, snapshotMap, compositeMap, newsMap, optMap, sentMap, holdingMap, spyBars, spyChg, qqqChg, qqqBars, smhBars, smhChg, tnxData };
}

async function fetchTNX(): Promise<{ close: number; chgBp: number }> {
  try {
    // range=1mo 确保有足够历史数据计算日变化
    const res = await fetch(
      "https://query1.finance.yahoo.com/v8/finance/chart/%5ETNX?interval=1d&range=1mo",
      { next: { revalidate: 300 }, headers: { "User-Agent": "Mozilla/5.0" } }
    );
    const data = await res.json();
    const closes: number[] = data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
    const valid = closes.filter((c) => c != null && !isNaN(c));
    if (!valid.length) return { close: 0, chgBp: 0 };
    const curr = valid.at(-1)!;
    const prev = valid.length >= 2 ? valid.at(-2)! : curr;
    return { close: +curr.toFixed(3), chgBp: +((curr - prev) * 100).toFixed(1) };
  } catch {
    return { close: 0, chgBp: 0 };
  }
}

const MARKET_BADGE: Record<string, string> = { US: "", JP: "🇯🇵", KR: "🇰🇷", CN: "🇨🇳", HK: "🇭🇰" };

export default async function Home() {
  const { wl, snapshotMap, compositeMap, newsMap, optMap, sentMap, holdingMap, spyBars, spyChg, qqqChg, qqqBars, smhBars, smhChg, tnxData } = await loadAllData();

  const totalCount = wl.groups.reduce((s, g) => s + g.holdings.length, 0);
  const today = new Date().toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" });

  return (
    <main className="min-h-screen p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Watchlist Monitor</h1>
          <p className="text-sm text-slate-500 mt-0.5">{today}</p>
        </div>
        <span className="text-xs text-slate-600">每5分钟刷新</span>
      </div>

      <MarketBar
        spyBars={spyBars} spyChg={spyChg} qqqChg={qqqChg}
        spyClose={+(spyBars.at(-1)?.c ?? 0).toFixed(2)}
        qqqClose={+(qqqBars.at(-1)?.c ?? 0).toFixed(2)}
        smhChg={smhChg}
        smhClose={+(smhBars.at(-1)?.c ?? 0).toFixed(2)}
        tnxClose={tnxData.close}
        tnxChgBp={tnxData.chgBp}
      />

      <div className="mt-6 mb-2 flex items-center justify-between gap-4 flex-wrap">
        <p className="text-slate-500 text-sm">{totalCount} 只标的 · {wl.groups.length} 个分组 · 按综合评分排序</p>
        <AddTickerForm />
      </div>

      {wl.groups.map((group) => {
        const snaps = group.holdings
          .map((h) => snapshotMap[h.ticker])
          .filter(Boolean)
          .sort((a, b) => (compositeMap[b!.ticker]?.total ?? 0) - (compositeMap[a!.ticker]?.total ?? 0));

        if (!snaps.length) return null;
        return (
          <section key={group.id} className="mt-8">
            <div className="flex items-center gap-3 mb-3">
              <h2 className="text-slate-300 font-semibold text-sm tracking-wide uppercase">{group.name}</h2>
              <div className="flex-1 h-px bg-slate-800" />
              <span className="text-slate-600 text-xs">{snaps.length} 只</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {snaps.map((snap) => {
                const holding = holdingMap[snap!.ticker];
                return (
                  <TickerCard
                    key={snap!.ticker}
                    snap={snap!}
                    news={newsMap[snap!.ticker] ?? []}
                    holding={holding}
                    marketBadge={MARKET_BADGE[holding?.market ?? "US"]}
                    composite={compositeMap[snap!.ticker]}
                    sentimentScore={sentMap[snap!.ticker] ?? null}
                    options={optMap[snap!.ticker] ?? null}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </main>
  );
}
