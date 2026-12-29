from datetime import date
from hashlib import sha256
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import selectinload

from app.checklist import TOPICS, day_in
from app.config import settings
from app.db import Db
from app.limits import PerHour
from app.models import Document, Tender
from app.regions import ROME
from app.schemas import DocumentDetail, Line

MAX_SIZE = 20 * 1024 * 1024

router = APIRouter(prefix="/api/v1", tags=["documents"])
uploads = PerHour(20)


def find(document_id: UUID, db: Db) -> Document:
    document = db.get(Document, document_id, options=[selectinload(Document.findings)])
    if document is None:
        raise HTTPException(404, "There is no such document")
    return document


Found = Annotated[Document, Depends(find)]


async def read_pdf(request: Request) -> bytes:
    """The body of the request. Stops as soon as it is too long."""
    content = bytearray()
    async for part in request.stream():
        content += part
        if len(content) > MAX_SIZE:
            raise HTTPException(413, "The file is larger than 20 MB")
    if b"%PDF-" not in content[:1024]:
        raise HTTPException(415, "The file is not a PDF")
    return bytes(content)


@router.post(
    "/tenders/{tender_id}/documents",
    status_code=201,
    response_model=DocumentDetail,
    dependencies=[Depends(uploads)],
    responses={
        404: {"description": "There is no such tender"},
        413: {"description": "The file is larger than 20 MB"},
        415: {"description": "The file is not a PDF"},
        503: {"description": "No language model is set up"},
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}},
        }
    },
)
def upload(
    tender_id: UUID,
    name: Annotated[Line, Query(min_length=1, max_length=200)],
    content: Annotated[bytes, Depends(read_pdf)],
    db: Db,
):
    if not settings.has_model:
        raise HTTPException(503, "No language model is set up")
    if db.get(Tender, tender_id) is None:
        raise HTTPException(404, "There is no such tender")
    document = Document(
        tender_id=tender_id, name=name, content=content, sha256=sha256(content).hexdigest()
    )
    db.add(document)
    db.commit()
    return document


@router.get("/documents/{document_id}", response_model=DocumentDetail)
def get_document(document: Found):
    order = [topic.key for topic in TOPICS]
    document.findings.sort(key=lambda finding: order.index(finding.topic))
    detail = DocumentDetail.model_validate(document)
    detail.other_deadline = other_deadline(document)
    return detail


def other_deadline(document: Document) -> date | None:
    """Buyers move deadlines with a new notice and leave the old day in the document."""
    quote = next((one.quote for one in document.findings if one.topic == "deadline"), None)
    day = day_in(quote or "")
    tender = document.tender
    moments = [tender.first_deadline, tender.last_deadline, *(lot.deadline for lot in tender.lots)]
    in_notice = {moment.astimezone(ROME).date() for moment in moments if moment}
    return None if day in in_notice else day


@router.get("/documents/{document_id}/file", response_class=Response)
def get_file(document: Found):
    """The PDF itself. An address that ends in #page=12 opens it on page 12."""
    headers = {"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"}
    return Response(document.content, media_type="application/pdf", headers=headers)


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(document: Found, db: Db) -> None:
    db.delete(document)
    db.commit()
