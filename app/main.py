import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.core.database import engine, Base
from app.api import watchlist, snapshot
from app.tasks.scheduler import start as start_scheduler, stop as stop_scheduler

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 启动：建表 + 启动调度器
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    start_scheduler()
    yield
    # 关闭
    stop_scheduler()
    await engine.dispose()


app = FastAPI(title="Watchlist Monitor", version="1.0.0", lifespan=lifespan)

app.include_router(watchlist.router)
app.include_router(snapshot.router)


@app.get("/health")
async def health():
    return {"status": "ok"}
