from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Computed,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    LargeBinary,
    Numeric,
    String,
    Text,
    func,
    select,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR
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
    added_at: Mapped[datetime] = mapped_column(server_default=func.now())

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


class Document(Base):
    """A file that somebody uploaded for a tender. Only who knows the id can open it."""

    __tablename__ = "documents"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    tender_id: Mapped[UUID] = mapped_column(
        ForeignKey("tenders.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str]
    content: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    sha256: Mapped[str] = mapped_column(index=True)
    uploaded_at: Mapped[datetime] = mapped_column(server_default=func.now())

    # waiting, reading, ready or failed
    status: Mapped[str] = mapped_column(default="waiting", index=True)
    problem: Mapped[str | None]
    attempts: Mapped[int] = mapped_column(default=0)
    touched_at: Mapped[datetime] = mapped_column(server_default=func.now())
    pages: Mapped[int | None]

    tender: Mapped[Tender] = relationship()
    findings: Mapped[list["Finding"]] = relationship(passive_deletes=True)


class Passage(Base):
    __tablename__ = "passages"
    __table_args__ = (Index("ix_passages_search", "search", postgresql_using="gin"),)

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    page: Mapped[int]
    heading: Mapped[str]
    text: Mapped[str]
    # No fixed length, because every model has its own.
    embedding: Mapped[list[float]] = mapped_column(Vector(), deferred=True)
    search: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed("to_tsvector('italian', heading || ' ' || text)", persisted=True),
        deferred=True,
    )


class Finding(Base):
    """What a document says about one topic. Without an answer, it says nothing about it."""

    __tablename__ = "findings"

    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), primary_key=True
    )
    topic: Mapped[str] = mapped_column(primary_key=True)
    answer: Mapped[str | None]
    page: Mapped[int | None]
    # The sentence in the document that proves the answer. Without it, somebody has to check.
    quote: Mapped[str | None]


class Alert(Base):
    """A saved search. The id is secret: whoever has the link can stop the emails."""

    __tablename__ = "alerts"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(index=True)
    language: Mapped[str]
    filters: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    confirmed_at: Mapped[datetime | None]
    # Tenders that were added after this moment are news.
    checked_at: Mapped[datetime] = mapped_column(server_default=func.now())

    @property
    def confirmed(self) -> bool:
        return self.confirmed_at is not None
