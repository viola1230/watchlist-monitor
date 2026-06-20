// 期权数据 — Yahoo Finance 免费接口

export interface OptionsSnapshot {
  ticker: string;
  putCallVolumeRatio: number | null;
  putCallOIRatio: number | null;
  atmIV: number | null;
  ivLabel: string;
  nearestExpiry: string | null;
  callVolume: number | null;
  putVolume: number | null;
  sentiment: "bullish" | "neutral" | "bearish" | "unknown";
}

export async function fetchOptions(ticker: string): Promise<OptionsSnapshot> {
  const base: OptionsSnapshot = {
    ticker, putCallVolumeRatio: null, putCallOIRatio: null,
    atmIV: null, ivLabel: "无数据", nearestExpiry: null,
    callVolume: null, putVolume: null, sentiment: "unknown",
  };

  // 仅支持美股期权
  if (ticker.match(/\.(T|KS|SZ|SS)$/)) return base;

  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v7/finance/options/${ticker}`,
      { next: { revalidate: 1800 }, headers: { "User-Agent": "Mozilla/5.0" } }
    );
    if (!res.ok) return base;
    const data = await res.json();

    const result = data?.optionChain?.result?.[0];
    if (!result) return base;

    const currentPrice = result.quote?.regularMarketPrice ?? 0;
    const options = result.options?.[0];
    if (!options) return base;

    const calls = options.calls ?? [];
    const puts = options.puts ?? [];

    const callVol = calls.reduce((s: number, c: any) => s + (c.volume ?? 0), 0);
    const putVol = puts.reduce((s: number, p: any) => s + (p.volume ?? 0), 0);
    const callOI = calls.reduce((s: number, c: any) => s + (c.openInterest ?? 0), 0);
    const putOI = puts.reduce((s: number, p: any) => s + (p.openInterest ?? 0), 0);

    const pcVol = callVol > 0 ? +(putVol / callVol).toFixed(2) : null;
    const pcOI = callOI > 0 ? +(putOI / callOI).toFixed(2) : null;

    // ATM IV
    let atmIV: number | null = null;
    if (currentPrice && calls.length) {
      const atm = calls.reduce((best: any, c: any) =>
        Math.abs(c.strike - currentPrice) < Math.abs(best.strike - currentPrice) ? c : best
      );
      atmIV = atm.impliedVolatility ? +(atm.impliedVolatility * 100).toFixed(1) : null;
    }

    const ivLabel = !atmIV ? "无数据"
      : atmIV < 25 ? "低波动"
      : atmIV < 45 ? "正常"
      : atmIV < 70 ? "偏高"
      : "极高";

    const sentiment = pcVol === null ? "unknown"
      : pcVol < 0.6 ? "bullish"
      : pcVol > 1.3 ? "bearish"
      : "neutral";

    return {
      ticker, putCallVolumeRatio: pcVol, putCallOIRatio: pcOI,
      atmIV, ivLabel,
      nearestExpiry: result.options?.[0]?.expirationDate
        ? new Date(result.options[0].expirationDate * 1000).toISOString().split("T")[0]
        : null,
      callVolume: callVol, putVolume: putVol, sentiment,
    };
  } catch {
    return base;
  }
}
