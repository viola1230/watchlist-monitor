"""
调度器 — APScheduler
所有时间均为北京时间（Asia/Shanghai / UTC+8）

新闻/财报/分析师：09:00 / 16:00 / 20:00
行情/期权/评分：  21:30 / 00:30 / 04:00
"""
import asyncio
import logging
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from app.tasks.news_report import run_news_report
from app.tasks.market_report import run_market_report

logger = logging.getLogger(__name__)

# 在 .env 或 config 中配置，或首次运行后硬编码
import os
FEISHU_CHAT_ID = os.environ.get("FEISHU_CHAT_ID", "")

scheduler = AsyncIOScheduler(timezone="Asia/Shanghai")


def _wrap(coro_func, *args):
    """把异步任务包成 APScheduler 可调用的同步函数"""
    def job():
        asyncio.create_task(coro_func(*args))
    return job


def setup_jobs():
    if not FEISHU_CHAT_ID:
        logger.error("FEISHU_CHAT_ID 未配置，调度器不启动")
        return

    # ── 新闻/财报/分析师 ──
    for hour in [9, 16, 20]:
        scheduler.add_job(
            _wrap(run_news_report, FEISHU_CHAT_ID),
            trigger=CronTrigger(hour=hour, minute=0, timezone="Asia/Shanghai"),
            id=f"news_report_{hour:02d}",
            replace_existing=True,
            misfire_grace_time=300,
        )
        logger.info(f"注册 NewsReport  {hour:02d}:00 CST")

    # ── 行情/期权/评分 ──
    for hour, minute in [(21, 30), (0, 30), (4, 0)]:
        scheduler.add_job(
            _wrap(run_market_report, FEISHU_CHAT_ID),
            trigger=CronTrigger(hour=hour, minute=minute, timezone="Asia/Shanghai"),
            id=f"market_report_{hour:02d}{minute:02d}",
            replace_existing=True,
            misfire_grace_time=300,
        )
        logger.info(f"注册 MarketReport {hour:02d}:{minute:02d} CST")


def start():
    setup_jobs()
    scheduler.start()
    logger.info("调度器已启动，共 6 个任务")


def stop():
    scheduler.shutdown()
    logger.info("调度器已停止")
