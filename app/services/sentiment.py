"""
情绪评分服务 — VADER（金融新闻快速评分）
输出：-1.0（极度悲观）到 +1.0（极度乐观）
"""
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
from dataclasses import dataclass

_analyzer = SentimentIntensityAnalyzer()

# 金融领域词汇增强
_FINANCE_BOOSTERS = {
    "beat": 2.0, "beats": 2.0, "bullish": 2.5, "surge": 2.0, "soar": 2.0,
    "rally": 1.8, "upgrade": 2.0, "outperform": 2.0, "record": 1.5,
    "miss": -2.0, "misses": -2.0, "bearish": -2.5, "crash": -2.5,
    "plunge": -2.0, "downgrade": -2.0, "underperform": -2.0, "layoff": -1.8,
    "lawsuit": -1.5, "investigation": -1.5, "recall": -1.5, "default": -2.5,
}

for word, score in _FINANCE_BOOSTERS.items():
    _analyzer.lexicon[word] = score


@dataclass
class SentimentResult:
    score: float          # -1 to 1 综合分
    positive: float       # 0 to 1
    negative: float       # 0 to 1
    neutral: float        # 0 to 1
    article_count: int


def score_text(text: str) -> float:
    """对单条文本打分，返回 compound score (-1 to 1)"""
    return _analyzer.polarity_scores(text)["compound"]


def score_articles(articles: list[dict]) -> SentimentResult:
    """
    对一组新闻文章打分（取 title + description 拼接）
    articles: [{"title": ..., "summary": ...}, ...]
    """
    if not articles:
        return SentimentResult(0.0, 0.0, 0.0, 1.0, 0)

    compounds, pos_list, neg_list, neu_list = [], [], [], []

    for a in articles:
        text = f"{a.get('title', '')}. {a.get('summary', a.get('description', ''))}"
        scores = _analyzer.polarity_scores(text)
        compounds.append(scores["compound"])
        pos_list.append(scores["pos"])
        neg_list.append(scores["neg"])
        neu_list.append(scores["neu"])

    n = len(compounds)
    return SentimentResult(
        score=round(sum(compounds) / n, 3),
        positive=round(sum(pos_list) / n, 3),
        negative=round(sum(neg_list) / n, 3),
        neutral=round(sum(neu_list) / n, 3),
        article_count=n,
    )


def sentiment_label(score: float) -> str:
    if score >= 0.35:  return "强正面"
    if score >= 0.10:  return "偏正面"
    if score <= -0.35: return "强负面"
    if score <= -0.10: return "偏负面"
    return "中性"


def sentiment_emoji(score: float) -> str:
    if score >= 0.35:  return "🟢"
    if score >= 0.10:  return "🔵"
    if score <= -0.35: return "🔴"
    if score <= -0.10: return "🟠"
    return "⚪"
