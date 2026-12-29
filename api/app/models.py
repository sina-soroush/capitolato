from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Computed,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Numeric,
    String,
    Text,
    func,
    select,
)
from sqlalchemy.dialects.postgresql import ARRAY, TSVECTOR
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    column_property,
    mapped_column,
    query_expression,
    relationship,
)


class Base(DeclarativeBase):
    type_annotation_map = {
        str: Text,
        datetime: DateTime(timezone=True),
        Decimal: Numeric(16, 2),
    }


class Tender(Base):
    __tablename__ = "tenders"
    __table_args__ = (Index("ix_tenders_search", "search", postgresql_using="gin"),)

    # TED's id for the whole procedure. It stays the same when a notice is corrected,
    # while the publication number changes.
    id: Mapped[UUID] = mapped_column(primary_key=True)
    publication_number: Mapped[str] = mapped_column(unique=True)
    published_on: Mapped[date]

    title: Mapped[str]
    official_title: Mapped[str]
    description: Mapped[str | None]
    buyer: Mapped[str]
    city: Mapped[str | None]

    kind: Mapped[str]
    cpv_codes: Mapped[list[str]] = mapped_column(ARRAY(Text))
    regions: Mapped[list[str]] = mapped_column(ARRAY(Text))
    nature: Mapped[str | None]
    procedure: Mapped[str | None]

    value: Mapped[Decimal | None]
    currency: Mapped[str | None] = mapped_column(String(3))

    # Lots can close on different days. A tender is open until the last one closes.
    first_deadline: Mapped[datetime]
    last_deadline: Mapped[datetime] = mapped_column(index=True)
    closes_at: Mapped[datetime] = query_expression()

    documents_url: Mapped[str | None]
    submission_url: Mapped[str | None]

    search: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('italian', official_title || ' ' || coalesce(description, '')"
            " || ' ' || buyer || ' ' || coalesce(city, ''))",
            persisted=True,
        ),
        deferred=True,
    )

    lots: Mapped[list["Lot"]] = relationship(order_by="Lot.number", passive_deletes=True)


class Lot(Base):
    __tablename__ = "lots"

    tender_id: Mapped[UUID] = mapped_column(
        ForeignKey("tenders.id", ondelete="CASCADE"), primary_key=True
    )
    number: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    title: Mapped[str | None]
    value: Mapped[Decimal | None]
    deadline: Mapped[datetime | None]


Tender.lot_count = column_property(
    select(func.count(Lot.number))
    .where(Lot.tender_id == Tender.id)
    .correlate_except(Lot)
    .scalar_subquery()
)


class Import(Base):
    __tablename__ = "imports"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    finished_at: Mapped[datetime] = mapped_column(server_default=func.now())
    found: Mapped[int]
    added: Mapped[int]
    changed: Mapped[int]
    skipped: Mapped[int]
