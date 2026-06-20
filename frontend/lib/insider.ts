// 内部人交易 — SEC EDGAR Form 4（免费官方 API）

export interface InsiderTrade {
  date: string;
  filerName: string;
  title: string;        // CEO / CFO / Director 等
  transactionType: "buy" | "sell" | "unknown";
  shares: number;
  pricePerShare: number | null;
  totalValue: number | null;
  form: string;
}

export interface InsiderSummary {
  trades: InsiderTrade[];
  netBuyValue: number;   // 过去90天净买入（正=净买入，负=净卖出）
  bigBuys: InsiderTrade[]; // >$100K 的买入
  signal: "bullish" | "neutral" | "bearish";
}

async function fetchEdgarFiling(ticker: string): Promise<InsiderTrade[]> {
  // EDGAR Full-Text Search API — Form 4 filings
  const url = new URL("https://efts.sec.gov/LATEST/search-index");
  url.searchParams.set("q", `"${ticker}"`);
  url.searchParams.set("forms", "4");
  url.searchParams.set("dateRange", "custom");
  const from = new Date(Date.now() - 90 * 86400000).toISOString().split("T")[0];
  url.searchParams.set("startdt", from);
  url.searchParams.set("enddt", new Date().toISOString().split("T")[0]);
  url.searchParams.set("hits.hits.total.value", "10");

  const res = await fetch(url.toString(), {
    next: { revalidate: 86400 },
    headers: { "User-Agent": "WatchlistMonitor research@example.com" },
  });
  if (!res.ok) return [];
  const data = await res.json();
  const hits = data?.hits?.hits ?? [];
  return hits.slice(0, 20).map((h: any) => {
    const src = h._source ?? {};
    return {
      date: src.file_date ?? "",
      filerName: src.display_names?.[0]?.name ?? "Unknown",
      title: src.display_names?.[0]?.forms?.[0] ?? "",
      transactionType: "unknown" as const,
      shares: 0,
      pricePerShare: null,
      totalValue: null,
      form: "4",
    };
  });
}

// OpenInsider 作为补充（HTML 解析，更丰富）
async function fetchOpenInsider(ticker: string): Promise<InsiderTrade[]> {
  try {
    const url = `https://openinsider.com/screener?s=${ticker}&o=&pl=&ph=&ll=&lh=&fd=90&td=0&tdr=&fdlyl=&fdlyh=&daysago=&vl=100&vh=&ocl=&och=&sic1=-1&sicl=100&sich=9999&grp=0&nfl=&nfh=&nil=&nih=&nol=&noh=&v2l=&v2h=&oc2l=&oc2h=&sortcol=0&cnt=20&Action=1`;
    const res = await fetch(url, {
      next: { revalidate: 86400 },
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return [];
    const html = await res.text();

    // 解析 HTML 表格
    const rows = [...html.matchAll(/<tr[^>]*class="[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi)];
    const trades: InsiderTrade[] = [];

    for (const row of rows.slice(1, 20)) {
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)]
        .map((m) => m[1].replace(/<[^>]+>/g, "").trim());
      if (cells.length < 12) continue;

      const tType = cells[6]?.toLowerCase();
      const transactionType: InsiderTrade["transactionType"] =
        tType === "p - purchase" ? "buy" :
        tType?.startsWith("s") ? "sell" : "unknown";

      const shares = parseInt(cells[8]?.replace(/,/g, "") ?? "0") || 0;
      const price = parseFloat(cells[9]?.replace(/[$,]/g, "") ?? "0") || null;
      const value = parseFloat(cells[10]?.replace(/[$,]/g, "") ?? "0") || null;

      if (transactionType === "unknown" || shares === 0) continue;
      trades.push({
        date: cells[1] ?? "",
        filerName: cells[3] ?? "",
        title: cells[4] ?? "",
        transactionType,
        shares,
        pricePerShare: price,
        totalValue: value ? value * 1000 : null, // OpenInsider 单位是千美元
        form: "4",
      });
    }
    return trades;
  } catch {
    return [];
  }
}

export async function getInsiderSummary(ticker: string): Promise<InsiderSummary> {
  // 只查美股
  if (ticker.match(/\.(T|KS|SZ|SS)$/)) {
    return { trades: [], netBuyValue: 0, bigBuys: [], signal: "neutral" };
  }

  const trades = await fetchOpenInsider(ticker);

  const netBuyValue = trades.reduce((sum, t) => {
    const val = t.totalValue ?? 0;
    return sum + (t.transactionType === "buy" ? val : -val);
  }, 0);

  const bigBuys = trades.filter(
    (t) => t.transactionType === "buy" && (t.totalValue ?? 0) >= 100_000
  );

  const signal: InsiderSummary["signal"] =
    bigBuys.length >= 2 ? "bullish" :
    netBuyValue > 200_000 ? "bullish" :
    netBuyValue < -500_000 ? "bearish" : "neutral";

  return { trades, netBuyValue, bigBuys, signal };
}
