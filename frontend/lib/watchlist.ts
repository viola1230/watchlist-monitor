// 本地 watchlist 存储（JSON 文件，Phase 1 无需后端）
import fs from "fs";
import path from "path";

const DATA_FILE = path.join(process.cwd(), "data", "watchlist.json");

export type Market = "US" | "CN" | "HK" | "JP" | "KR";

export interface HoldingConfig {
  ticker: string;
  market?: Market;
  entryPrice?: number;
  targetPrice?: number;
  stopLoss?: number;
  thesis?: string;
  tags?: string[];
}

export interface WatchlistData {
  groups: Array<{
    id: string;
    name: string;
    holdings: HoldingConfig[];
  }>;
}

function ensureFile(): WatchlistData {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    const initial: WatchlistData = {
      groups: [
        {
          id: "default",
          name: "核心持仓",
          holdings: [
            { ticker: "NVDA", thesis: "AI算力龙头" },
            { ticker: "AAPL", thesis: "消费电子+服务" },
            { ticker: "TSLA", thesis: "电动车+能源" },
          ],
        },
      ],
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
}

export function readWatchlist(): WatchlistData {
  return ensureFile();
}

export function writeWatchlist(data: WatchlistData) {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

export function getAllTickers(): string[] {
  const data = readWatchlist();
  return data.groups.flatMap((g) => g.holdings.map((h) => h.ticker));
}
