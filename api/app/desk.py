"""What can be looked up about tenders. The assistant and the MCP server share these tools."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field
from sqlalchemy import Select, case, false, func, select
from sqlalchemy.orm import Session, selectinload, with_expression

from app.config import settings
from app.models import Tender
from app.regions import CODE, NAME, ROME, Region
from app.schemas import Filters, Kind
from app.tenders import count, find, matching, next_deadline, within_value

# People say "gare Consip" or "cloud tenders". Not every notice has these words.
EVERYWHERE = set("gara gare bando bandi appalto appalti aperta aperte tender tenders open".split())


class FoundTender(BaseModel):
    id: UUID
    title: str
    buyer: str
    city: str | None
    kind: Kind
    regions: list[str]
    value: Decimal | None
    lots: int
    closes_at: datetime
    url: str


class Group(BaseModel):
    name: str
    tenders: int
    value: Decimal


class Found(BaseModel):
    total: int = Field(description="How many tenders fit, also those that are not listed")
    total_value: Decimal
    order: Literal["deadline", "value"]
    tenders: list[FoundTender]
    groups: list[Group]
    note: str | None
    url: str | None = Field(description="The same search on the website")


class LotFacts(BaseModel):
    number: int
    title: str | None
    value: Decimal | None


class TenderFacts(FoundTender):
    official_title: str
    description: str | None
    procedure: str | None
    published_on: str
    lot_list: list[LotFacts]
    documents_url: str | None
    notice: str


class Desk:
    def __init__(self, db: Session, now: datetime) -> None:
        self.db = db
        self.now = now

    def search_tenders(
        self,
        words: Annotated[
            str,
            Field(
                description="A subject or a buyer in Italian, for example: cloud, or: Consip. "
                "Leave it empty unless the question names one."
            ),
        ] = "",
        kind: Annotated[
            Kind | None,
            Field(
                description="development: building software. support: assistance, maintenance, "
                "help desk. consulting: advice. software: licences and SaaS. systems: servers, "
                "networks, cloud. data: data and digitisation. services: other IT services."
            ),
        ] = None,
        region: Region | None = None,
        min_value: Annotated[int | None, Field(description="Lowest value in euros")] = None,
        max_value: Annotated[int | None, Field(description="Highest value in euros")] = None,
        closes_within_days: Annotated[
            int | None, Field(description="Closes within this many days from today")
        ] = None,
        at_least_days_left: Annotated[
            int, Field(description="Leaves at least this many days to prepare a bid")
        ] = 0,
        order: Annotated[
            Literal["deadline", "value"], Field(description="Next deadline or highest value first")
        ] = "deadline",
        count_by: Annotated[
            Literal["kind", "region", "buyer", "month"] | None,
            Field(
                description="Counts the tenders of each kind, region, buyer or month of the "
                "deadline instead of listing them. For questions like: which region has the most?"
            ),
        ] = None,
    ) -> Found:
        """Counts the open tenders that fit, adds up their value and lists the first ten."""
        filters = Filters(
            q=" ".join(word for word in words.split() if word.lower() not in EVERYWHERE),
            # There is nothing to compare when only one kind or region is counted.
            kind=kind if count_by != "kind" else None,
            region=CODE[region] if region and count_by != "region" else None,
            min_value=min_value or None,
            max_value=max_value or None,
            max_days=closes_within_days,
            min_days=at_least_days_left,
        )
        query = within_value(matching(self.now, filters), filters)
        address, note = filters.address, None
        if len(filters.q.split()) > 1 and not count(self.db, query):
            query, note = self._closest(filters)
            address = None
        by_value = [Tender.value.desc().nulls_last()] if order == "value" else []
        listed = [] if count_by else self.db.scalars(find(self.now, query, *by_value).limit(10))
        total_value = select(func.coalesce(func.sum(Tender.value), 0)).where(Tender.id.in_(query))
        return Found(
            total=count(self.db, query),
            total_value=self.db.scalar(total_value),
            order=order,
            tenders=[FoundTender(**_summary(tender)) for tender in listed],
            groups=self._groups(query, count_by) if count_by else [],
            note=note,
            url=settings.site_url + address if address else None,
        )

    def read_tender(
        self, id: Annotated[UUID, Field(description="The id from search_tenders")]
    ) -> TenderFacts | None:
        """Everything the notice says about one tender, with its description and lots."""
        tender = self.db.scalar(
            select(Tender)
            .options(
                with_expression(Tender.closes_at, next_deadline(self.now)),
                selectinload(Tender.lots),
            )
            .where(Tender.id == id)
        )
        if tender is None:
            return None
        return TenderFacts(
            **_summary(tender),
            official_title=tender.official_title,
            description=tender.description,
            procedure=tender.procedure,
            published_on=tender.published_on.isoformat(),
            lot_list=[LotFacts(number=o.number, title=o.title, value=o.value) for o in tender.lots],
            documents_url=tender.documents_url,
            notice=tender.publication_number,
        )

    def _closest(self, filters: Filters) -> tuple[Select, str]:
        """When no tender has all the words, those that have the most of them."""
        words = filters.q.split()
        others = filters.model_copy(update={"q": ""})
        query = within_value(matching(self.now, others), others)
        fits = [Tender.search.op("@@")(func.websearch_to_tsquery("italian", w)) for w in words]
        hits = sum(case((one, 1), else_=0) for one in fits)
        most = self.db.scalar(select(func.max(hits)).where(Tender.id.in_(query))) or 0
        note = f"No open tender has all these words. The ones here have {most} of {len(words)}."
        return query.where(hits == most if most else false()), note

    def _groups(self, query: Select, count_by: str) -> list[Group]:
        closes_at = func.timezone("Europe/Rome", next_deadline(self.now))
        name = {
            "kind": Tender.kind,
            "region": func.unnest(Tender.regions),
            "buyer": Tender.buyer,
            "month": func.to_char(closes_at, "YYYY-MM"),
        }[count_by]
        row = select(name.label("name"), Tender.value).where(Tender.id.in_(query)).subquery()
        groups = self.db.execute(
            select(row.c.name, func.count(), func.coalesce(func.sum(row.c.value), 0))
            .group_by(row.c.name)
            .order_by(func.count().desc(), row.c.name)
            .limit(25)
        )
        return [Group(name=NAME.get(n, n), tenders=t, value=v) for n, t, v in groups]


def _summary(tender: Tender) -> dict:
    return {
        "id": tender.id,
        "title": tender.title,
        "buyer": tender.buyer,
        "city": tender.city,
        "kind": tender.kind,
        "regions": [NAME.get(code, code) for code in tender.regions],
        "value": tender.value,
        "lots": tender.lot_count,
        "closes_at": tender.closes_at.astimezone(ROME),
        "url": f"{settings.site_url}/tender/{tender.id}",
    }
