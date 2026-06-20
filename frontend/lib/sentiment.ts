// 情绪评分 — 调用后端 /api/sentiment 路由，由 Python VADER 计算

export interface SentimentResult {
  score: number;        // -1 to 1
  positive: number;
  negative: number;
  neutral: number;
  articleCount: number;
  label: string;
  emoji: string;
}

export function sentimentLabel(score: number): string {
  if (score >= 0.35)  return "强正面";
  if (score >= 0.10)  return "偏正面";
  if (score <= -0.35) return "强负面";
  if (score <= -0.10) return "偏负面";
  return "中性";
}

export function sentimentEmoji(score: number): string {
  if (score >= 0.35)  return "🟢";
  if (score >= 0.10)  return "🔵";
  if (score <= -0.35) return "🔴";
  if (score <= -0.10) return "🟠";
  return "⚪";
}

export function sentimentColor(score: number): string {
  if (score >= 0.35)  return "text-emerald-400";
  if (score >= 0.10)  return "text-blue-400";
  if (score <= -0.35) return "text-red-400";
  if (score <= -0.10) return "text-orange-400";
  return "text-slate-400";
}
