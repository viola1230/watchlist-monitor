import { NextRequest, NextResponse } from "next/server";
import { readWatchlist, writeWatchlist } from "@/lib/watchlist";

export async function POST(req: NextRequest) {
  const { ticker, thesis, entryPrice, targetPrice, stopLoss } = await req.json();
  if (!ticker) return NextResponse.json({ error: "ticker required" }, { status: 400 });

  const data = readWatchlist();
  const group = data.groups[0];
  if (group.holdings.some((h) => h.ticker === ticker.toUpperCase())) {
    return NextResponse.json({ error: "already exists" }, { status: 409 });
  }
  group.holdings.push({ ticker: ticker.toUpperCase(), thesis, entryPrice, targetPrice, stopLoss });
  writeWatchlist(data);
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { ticker } = await req.json();
  const data = readWatchlist();
  for (const group of data.groups) {
    group.holdings = group.holdings.filter((h) => h.ticker !== ticker.toUpperCase());
  }
  writeWatchlist(data);
  return NextResponse.json({ ok: true });
}
