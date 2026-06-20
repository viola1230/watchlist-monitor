from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from app.core.database import get_db
from app.models.watchlist import WatchlistGroup, Holding, Market

router = APIRouter(prefix="/api/watchlist", tags=["watchlist"])


# ── Schemas ──

class GroupCreate(BaseModel):
    name: str
    description: str | None = None


class HoldingCreate(BaseModel):
    ticker: str
    market: Market = Market.US
    entry_price: float | None = None
    target_price: float | None = None
    stop_loss: float | None = None
    thesis: str | None = None
    tags: list[str] = []


class HoldingOut(BaseModel):
    id: int
    ticker: str
    market: Market
    entry_price: float | None
    target_price: float | None
    stop_loss: float | None
    thesis: str | None
    tags: list[str]

    model_config = {"from_attributes": True}


class GroupOut(BaseModel):
    id: int
    name: str
    description: str | None
    holdings: list[HoldingOut] = []

    model_config = {"from_attributes": True}


# ── Routes ──

@router.get("/groups", response_model=list[GroupOut])
async def list_groups(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(WatchlistGroup))
    return result.scalars().all()


@router.post("/groups", response_model=GroupOut, status_code=201)
async def create_group(body: GroupCreate, db: AsyncSession = Depends(get_db)):
    group = WatchlistGroup(name=body.name, description=body.description)
    db.add(group)
    await db.commit()
    await db.refresh(group)
    return group


@router.post("/groups/{group_id}/holdings", response_model=HoldingOut, status_code=201)
async def add_holding(group_id: int, body: HoldingCreate, db: AsyncSession = Depends(get_db)):
    group = await db.get(WatchlistGroup, group_id)
    if not group:
        raise HTTPException(404, "Group not found")
    holding = Holding(
        group_id=group_id,
        ticker=body.ticker.upper(),
        market=body.market,
        entry_price=body.entry_price,
        target_price=body.target_price,
        stop_loss=body.stop_loss,
        thesis=body.thesis,
        tags=",".join(body.tags),
    )
    db.add(holding)
    await db.commit()
    await db.refresh(holding)
    holding.tags = holding.tags.split(",") if holding.tags else []
    return holding


@router.delete("/groups/{group_id}/holdings/{holding_id}", status_code=204)
async def remove_holding(group_id: int, holding_id: int, db: AsyncSession = Depends(get_db)):
    holding = await db.get(Holding, holding_id)
    if not holding or holding.group_id != group_id:
        raise HTTPException(404, "Holding not found")
    await db.delete(holding)
    await db.commit()
