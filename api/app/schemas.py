from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Literal
from urllib.parse import urlencode
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, computed_field


class Kind(StrEnum):
    DEVELOPMENT = "development"
    SUPPORT = "support"
    CONSULTING = "consulting"
    SOFTWARE = "software"
    SYSTEMS = "systems"
    DATA = "data"
    SERVICES = "services"


def one_line(text: str) -> str:
    """Without line breaks and other characters that do not belong in a search or a subject."""
    return " ".join("".join(c if c.isprintable() else " " for c in text).split())


Line = Annotated[str, AfterValidator(one_line)]


class Filters(BaseModel):
    """One search, the same for the website, the assistant, MCP and the emails."""

    q: Line = Field("", max_length=200, description="Words to look for")
    kind: Kind | None = None
    region: str | None = Field(None, pattern=r"^IT[A-Z]\d$", examples=["ITC1"])
    min_value: Decimal | None = Field(None, gt=0)
    max_value: Decimal | None = Field(None, gt=0)
    min_days: int = Field(0, ge=0, le=365)
    max_days: int | None = Field(None, ge=0, le=365)

    @property
    def address(self) -> str | None:
        """Where the website shows this search. Its form has no lowest value and no last day."""
        if self.min_value is not None or self.max_days is not None:
            return None
        fields = {
            "q": self.q,
            "kind": self.kind,
            "region": self.region,
            "max": int(self.max_value or 0),
            "days": self.min_days,
        }
        query = urlencode({name: value for name, value in fields.items() if value})
        return f"/?{query}" if query else "/"


class FromRow(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class TenderSummary(FromRow):
    id: UUID
    title: str
    buyer: str
    city: str | None
    kind: Kind
    regions: list[str]
    value: Decimal | None
    currency: str | None
    lot_count: int
    published_on: date
    closes_at: datetime


class TenderList(BaseModel):
    total: int
    without_value: int
    tenders: list[TenderSummary]


class LotDetail(FromRow):
    number: int
    title: str | None
    value: Decimal | None
    deadline: datetime | None


class TenderDetail(TenderSummary):
    publication_number: str
    official_title: str
    description: str | None
    cpv_codes: list[str]
    nature: str | None
    procedure: str | None
    documents_url: str | None
    submission_url: str | None
    lots: list[LotDetail]

    @computed_field
    @property
    def ted_url(self) -> str:
        return f"https://ted.europa.eu/it/notice/-/detail/{self.publication_number}"


class Overview(BaseModel):
    updated_at: datetime | None
    open: int
    kinds: dict[Kind, int]
    regions: dict[str, int]
    # What this installation can do. Both need settings of their own.
    assistant: bool
    alerts: bool


class FindingDetail(FromRow):
    topic: str
    answer: str | None
    page: int | None
    quote: str | None


class DocumentDetail(FromRow):
    id: UUID
    tender_id: UUID
    name: str
    status: Literal["waiting", "reading", "ready", "failed"]
    problem: Literal["broken", "locked", "scanned", "long", "model"] | None
    pages: int | None
    findings: list[FindingDetail]
    # The closing day in the document, when the notice names another one.
    other_deadline: date | None = None
