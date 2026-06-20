import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const ticker = req.nextUrl.searchParams.get("ticker");
  if (!ticker) return NextResponse.json([], { status: 400 });

  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey) return NextResponse.json([]);

  const from = new Date(Date.now() - 86400000).toISOString().split("T")[0];
  const url = new URL("https://newsapi.org/v2/everything");
  url.searchParams.set("q", ticker);
  url.searchParams.set("language", "en");
  url.searchParams.set("sortBy", "publishedAt");
  url.searchParams.set("from", from);
  url.searchParams.set("pageSize", "10");
  url.searchParams.set("apiKey", apiKey);

  try {
    const res = await fetch(url.toString(), { next: { revalidate: 900 } });
    const data = await res.json();
    const articles = (data.articles ?? []).filter(
      (a: any) => a.title && !a.title.includes("[Removed]")
    );
    return NextResponse.json(
      articles.map((a: any, i: number) => ({
        id: String(i),
        title: a.title,
        article_url: a.url,
        published_utc: a.publishedAt,
        description: a.description,
        publisher: { name: a.source?.name ?? "" },
      }))
    );
  } catch {
    return NextResponse.json([]);
  }
}
