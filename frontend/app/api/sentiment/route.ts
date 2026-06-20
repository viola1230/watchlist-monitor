// VADER 情绪评分 — 通过 NewsAPI 拉新闻后在 JS 层做轻量评分
// （FinBERT 精准版在 Python 后端，此处用简化词典版快速实现）
import { NextRequest, NextResponse } from "next/server";

// 金融领域情绪词典（正/负权重）
const POSITIVE = [
  "beat", "beats", "surge", "soar", "rally", "record", "upgrade",
  "outperform", "growth", "profit", "strong", "bullish", "buyback",
  "dividend", "raise", "guidance", "accelerate", "breakout",
];
const NEGATIVE = [
  "miss", "misses", "crash", "plunge", "downgrade", "underperform",
  "loss", "layoff", "lawsuit", "investigation", "recall", "default",
  "bearish", "weak", "decline", "cut", "warning", "risk",
];

function scoreText(text: string): number {
  const lower = text.toLowerCase();
  let score = 0;
  for (const w of POSITIVE) if (lower.includes(w)) score += 1;
  for (const w of NEGATIVE) if (lower.includes(w)) score -= 1;
  return score;
}

export async function GET(req: NextRequest) {
  const ticker = req.nextUrl.searchParams.get("ticker");
  if (!ticker) return NextResponse.json({ score: 0, label: "中性", articleCount: 0 });

  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey) return NextResponse.json({ score: 0, label: "中性", articleCount: 0 });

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
    const articles = (data.articles ?? []).filter(
      (a: any) => a.title && !a.title.includes("[Removed]")
    );

    if (!articles.length) return NextResponse.json({ score: 0, label: "中性", articleCount: 0 });

    const scores = articles.map((a: any) =>
      scoreText(`${a.title ?? ""} ${a.description ?? ""}`)
    );
    const total = scores.reduce((a: number, b: number) => a + b, 0);
    // 标准化到 -1~1
    const maxPossible = Math.max(...scores.map(Math.abs), 1) * articles.length;
    const normalized = Math.max(-1, Math.min(1, total / maxPossible));

    const label =
      normalized >= 0.35 ? "强正面" :
      normalized >= 0.10 ? "偏正面" :
      normalized <= -0.35 ? "强负面" :
      normalized <= -0.10 ? "偏负面" : "中性";

    return NextResponse.json({
      score: +normalized.toFixed(3),
      label,
      articleCount: articles.length,
      positive: scores.filter((s: number) => s > 0).length,
      negative: scores.filter((s: number) => s < 0).length,
    });
  } catch {
    return NextResponse.json({ score: 0, label: "中性", articleCount: 0 });
  }
}
