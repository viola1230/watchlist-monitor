"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AddTickerForm() {
  const [ticker, setTicker] = useState("");
  const [thesis, setThesis] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticker.trim()) return;
    setLoading(true);
    await fetch("/api/holdings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticker: ticker.toUpperCase(), thesis }),
    });
    setTicker("");
    setThesis("");
    setLoading(false);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        value={ticker}
        onChange={(e) => setTicker(e.target.value.toUpperCase())}
        placeholder="股票代码 (e.g. NVDA)"
        maxLength={10}
        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 w-36 focus:outline-none focus:border-blue-500"
      />
      <input
        value={thesis}
        onChange={(e) => setThesis(e.target.value)}
        placeholder="投资逻辑（可选）"
        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 flex-1 focus:outline-none focus:border-blue-500"
      />
      <button
        type="submit"
        disabled={loading || !ticker.trim()}
        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
      >
        {loading ? "…" : "+ 添加"}
      </button>
    </form>
  );
}
