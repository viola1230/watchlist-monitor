#!/usr/bin/env python
"""
独立调度进程 — 不需要 Web 服务器
用法：uv run python run_scheduler.py

调度时间（北京时间）：
  新闻/财报/分析师：09:00 / 16:00 / 20:00
  行情/期权/评分：  21:30 / 00:30 / 04:00
"""
import asyncio
import logging
import signal
import sys
from datetime import datetime, timezone, timedelta

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("scheduler")

CST = timezone(timedelta(hours=8))


async def main():
    from app.tasks.scheduler import start, stop, FEISHU_CHAT_ID

    if not FEISHU_CHAT_ID:
        logger.error("请在 app/tasks/scheduler.py 中设置 FEISHU_CHAT_ID")
        sys.exit(1)

    start()
    logger.info(f"调度器运行中 · 当前北京时间 {datetime.now(CST).strftime('%Y-%m-%d %H:%M:%S')}")
    logger.info("任务计划：")
    logger.info("  新闻/财报/分析师 → 09:00 / 16:00 / 20:00 CST")
    logger.info("  行情/期权/评分   → 21:30 / 00:30 / 04:00 CST")
    logger.info("按 Ctrl+C 停止")

    loop = asyncio.get_event_loop()

    def _shutdown(sig, frame):
        logger.info(f"收到信号 {sig}，停止调度器...")
        stop()
        loop.stop()

    signal.signal(signal.SIGINT, _shutdown)
    signal.signal(signal.SIGTERM, _shutdown)

    # 保持运行
    try:
        while True:
            await asyncio.sleep(60)
    except (asyncio.CancelledError, KeyboardInterrupt):
        stop()


if __name__ == "__main__":
    asyncio.run(main())
