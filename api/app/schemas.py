from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, computed_field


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
    # Reading documents needs a language model.
    assistant: bool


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
