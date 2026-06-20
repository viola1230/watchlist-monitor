// 机构持仓 — SEC EDGAR 13F（免费，季度更新）

export interface InstitutionHolding {
  institutionName: string;
  shares: number;
  value: number;        // USD
  changeType: "new" | "increase" | "decrease" | "same";
  changePct: number | null;
  filedDate: string;
}

export interface InstitutionSummary {
  topHolders: InstitutionHolding[];
  totalInstitutionalShares: number;
  institutionCount: number;
  netChange: "increasing" | "decreasing" | "stable" | "unknown";
  filedDate: string | null;
}

// EDGAR 公司 CIK 查询
async function getCIK(ticker: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://www.sec.gov/cgi-bin/browse-edgar?company=&CIK=${ticker}&type=13F&dateb=&owner=include&count=10&search_text=&action=getcompany&output=atom`,
      { next: { revalidate: 86400 }, headers: { "User-Agent": "WatchlistMonitor research@example.com" } }
    );
    if (!res.ok) return null;
    const xml = await res.text();
    const match = xml.match(/CIK=(\d+)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

// 从 EDGAR company facts API 获取机构持仓
async function fetchEdgar13F(ticker: string): Promise<InstitutionSummary> {
  const empty: InstitutionSummary = {
    topHolders: [], totalInstitutionalShares: 0,
    institutionCount: 0, netChange: "unknown", filedDate: null,
  };

  try {
    // 使用 EDGAR 全文搜索查找该 ticker 的 13F 持仓人
    const url = `https://efts.sec.gov/LATEST/search-index?q="${ticker}"&forms=13F-HR&dateRange=custom&startdt=${
      new Date(Date.now() - 120 * 86400000).toISOString().split("T")[0]
    }&enddt=${new Date().toISOString().split("T")[0]}&hits.hits._source.period_of_report=true`;

    const res = await fetch(url, {
      next: { revalidate: 86400 * 7 },
      headers: { "User-Agent": "WatchlistMonitor research@example.com" },
    });
    if (!res.ok) return empty;
    const data = await res.json();
    const hits = (data?.hits?.hits ?? []).slice(0, 10);
    if (!hits.length) return empty;

    const holders: InstitutionHolding[] = hits.map((h: any) => ({
      institutionName: h._source?.display_names?.[0]?.name ?? h._source?.entity_name ?? "Unknown",
      shares: 0,
      value: 0,
      changeType: "same" as const,
      changePct: null,
      filedDate: h._source?.file_date ?? "",
    }));

    return {
      topHolders: holders.slice(0, 5),
      totalInstitutionalShares: 0,
      institutionCount: hits.length,
      netChange: "unknown",
      filedDate: holders[0]?.filedDate ?? null,
    };
  } catch {
    return empty;
  }
}

export async function getInstitutionSummary(ticker: string): Promise<InstitutionSummary> {
  if (ticker.match(/\.(T|KS|SZ|SS)$/)) {
    return { topHolders: [], totalInstitutionalShares: 0, institutionCount: 0, netChange: "unknown", filedDate: null };
  }
  return fetchEdgar13F(ticker);
}
