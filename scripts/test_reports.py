"""
手动触发测试，不用等到定时时间
用法：
  uv run python scripts/test_reports.py news    # 测试新闻报
  uv run python scripts/test_reports.py market  # 测试行情报
  uv run python scripts/test_reports.py all     # 两个都发
"""
import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.tasks.scheduler import FEISHU_CHAT_ID
from app.tasks.news_report import run_news_report
from app.tasks.market_report import run_market_report


async def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    chat_id = FEISHU_CHAT_ID
    if not chat_id:
        print("❌ FEISHU_CHAT_ID 未配置，请在 app/tasks/scheduler.py 中设置")
        return

    if mode in ("news", "all"):
        print("发送新闻/财报/分析师简报...")
        await run_news_report(chat_id)
        print("✅ 新闻报发送完成")

    if mode in ("market", "all"):
        print("发送行情/期权/评分简报...")
        await run_market_report(chat_id)
        print("✅ 行情报发送完成")


if __name__ == "__main__":
    asyncio.run(main())
