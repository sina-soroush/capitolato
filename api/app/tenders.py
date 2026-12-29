from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import ColumnElement, Select, case, func, or_, select
from sqlalchemy.orm import Session, selectinload, with_expression

from app.config import settings
from app.db import Db
from app.models import Import, Lot, Tender
from app.schemas import Filters, Overview, TenderDetail, TenderList

router = APIRouter(prefix="/api/v1", tags=["tenders"])


def get_now() -> datetime:
    return datetime.now(UTC)


Now = Annotated[datetime, Depends(get_now)]


def next_deadline(now: datetime) -> ColumnElement[datetime]:
    return case((Tender.first_deadline >= now, Tender.first_deadline), else_=Tender.last_deadline)


def count(db: Session, query: Select) -> int:
    return db.scalar(select(func.count()).select_from(query.subquery()))


def matching(now: datetime, filters: Filters) -> Select:
    """The ids of the open tenders that fit everything but the limits on the value."""
    closes_at = next_deadline(now)
    query = select(Tender.id).where(closes_at >= now + timedelta(days=filters.min_days))
    if filters.max_days is not None:
        query = query.where(closes_at <= now + timedelta(days=filters.max_days))
    if filters.q:
        words = func.websearch_to_tsquery("italian", filters.q)
        query = query.where(Tender.search.op("@@")(words))
    if filters.kind:
        query = query.where(Tender.kind == filters.kind)
    if filters.region:
        query = query.where(Tender.regions.contains([filters.region]))
    return query


def within_value(query: Select, filters: Filters) -> Select:
    # A small company can bid for a single lot of a large tender.
    if filters.min_value is not None:
        query = query.where(Tender.value >= filters.min_value)
    if filters.max_value is not None:
        lot = Tender.lots.any(Lot.value <= filters.max_value)
        query = query.where(or_(Tender.value <= filters.max_value, lot))
    return query


def find(now: datetime, query: Select, *order: ColumnElement) -> Select:
    """The tenders themselves, the next deadline first unless there is another order."""
    closes_at = next_deadline(now)
    return (
        select(Tender)
        .options(with_expression(Tender.closes_at, closes_at))
        .where(Tender.id.in_(query))
        .order_by(*order, closes_at, Tender.value.desc().nulls_last(), Tender.id)
    )


@router.get("/tenders", response_model=TenderList)
def list_tenders(
    db: Db,
    now: Now,
    filters: Annotated[Filters, Query()],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    fits = matching(now, filters)
    query = within_value(fits, filters)
    limited = filters.min_value is not None or filters.max_value is not None
    return {
        "total": count(db, query),
        "without_value": count(db, fits.where(Tender.value.is_(None))) if limited else 0,
        "tenders": db.scalars(find(now, query).limit(limit).offset(offset)).all(),
    }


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
        alerts=bool(settings.smtp_url),
    )
