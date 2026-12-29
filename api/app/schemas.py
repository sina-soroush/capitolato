from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, computed_field


class Kind(StrEnum):
    DEVELOPMENT = "development"
    SUPPORT = "support"
    CONSULTING = "consulting"
    SOFTWARE = "software"
    SYSTEMS = "systems"
    DATA = "data"
    SERVICES = "services"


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
