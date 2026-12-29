from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import ColumnElement, Select, case, func, or_, select
from sqlalchemy.orm import Session, selectinload, with_expression

from app.config import settings
from app.db import Db
from app.models import Import, Lot, Tender
from app.schemas import Kind, Overview, TenderDetail, TenderList

router = APIRouter(prefix="/api/v1", tags=["tenders"])


def get_now() -> datetime:
    return datetime.now(UTC)


Now = Annotated[datetime, Depends(get_now)]


def next_deadline(now: datetime) -> ColumnElement[datetime]:
    return case((Tender.first_deadline >= now, Tender.first_deadline), else_=Tender.last_deadline)


def count(db: Session, query: Select) -> int:
    return db.scalar(select(func.count()).select_from(query.subquery()))


@router.get("/tenders", response_model=TenderList)
def list_tenders(
    db: Db,
    now: Now,
    q: Annotated[str, Query(max_length=200, description="Words to look for")] = "",
    kind: Kind | None = None,
    region: Annotated[str | None, Query(pattern=r"^IT[A-Z]\d$", examples=["ITC1"])] = None,
    max_value: Annotated[Decimal | None, Query(gt=0)] = None,
    min_days: Annotated[int, Query(ge=0, le=365)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    closes_at = next_deadline(now)
    query = select(Tender.id).where(closes_at >= now + timedelta(days=min_days))
    if q.strip():
        query = query.where(Tender.search.op("@@")(func.websearch_to_tsquery("italian", q)))
    if kind:
        query = query.where(Tender.kind == kind)
    if region:
        query = query.where(Tender.regions.contains([region]))

    without_value = 0
    if max_value is not None:
        without_value = count(db, query.where(Tender.value.is_(None)))
        # A small company can bid for a single lot of a large tender.
        query = query.where(or_(Tender.value <= max_value, Tender.lots.any(Lot.value <= max_value)))

    tenders = db.scalars(
        select(Tender)
        .options(with_expression(Tender.closes_at, closes_at))
        .where(Tender.id.in_(query))
        .order_by(closes_at, Tender.value.desc().nulls_last(), Tender.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return {"total": count(db, query), "without_value": without_value, "tenders": tenders}


@router.get(
    "/tenders/{tender_id}",
    response_model=TenderDetail,
    responses={404: {"description": "There is no such tender"}},
)
def get_tender(tender_id: UUID, db: Db, now: Now):
    tender = db.scalar(
        select(Tender)
        .options(
            with_expression(Tender.closes_at, next_deadline(now)),
            selectinload(Tender.lots),
        )
        .where(Tender.id == tender_id)
    )
    if tender is None:
        raise HTTPException(404, "There is no such tender")
    return tender


@router.get("/overview")
def get_overview(db: Db, now: Now) -> Overview:
    is_open = Tender.last_deadline >= now
    kinds = select(Tender.kind, func.count()).where(is_open).group_by(Tender.kind)
    region = select(func.unnest(Tender.regions).label("code")).where(is_open).subquery()
    regions = select(region.c.code, func.count()).group_by(region.c.code)
    return Overview(
        updated_at=db.scalar(select(func.max(Import.finished_at))),
        open=db.scalar(select(func.count()).where(is_open)),
        kinds=dict(db.execute(kinds).all()),
        regions=dict(db.execute(regions).all()),
        assistant=settings.has_model,
    )
