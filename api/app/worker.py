"""Does the slow work next to the API: python -m app.worker"""

import logging
import time
from datetime import timedelta

from openai import OpenAIError
from sqlalchemy import delete, func, insert, literal, select
from sqlalchemy.orm import Session

from app import alerts, llm
from app.checklist import TOPICS, look_up
from app.config import settings
from app.db import engine
from app.models import Document, Finding, Passage, Tender
from app.reading import Unreadable, read_pages, split

log = logging.getLogger("worker")

ATTEMPTS = 3
SILENCE = timedelta(minutes=10)  # After this, whoever was reading a document has stopped.
KEEP = timedelta(days=30)  # Documents are deleted this long after their tender has closed.
ROUND = 300  # Every so many seconds it cleans up and looks whether an import brought news.


def claim(db: Session) -> Document | None:
    """Takes the next document. Two workers never take the same one."""
    # After a failure it waits a minute, then two. The model may just be starting.
    rested = Document.touched_at <= func.now() - Document.attempts * literal(timedelta(minutes=1))
    waiting = (Document.status == "waiting") & rested
    abandoned = (Document.status == "reading") & (Document.touched_at < func.now() - SILENCE)
    document = db.scalar(
        select(Document)
        .where(waiting | abandoned)
        .order_by(Document.uploaded_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if document:
        document.status = "reading"
        document.attempts += 1
        document.touched_at = func.now()
        db.commit()
    return document


def index(db: Session, document: Document, pages: list[str]) -> None:
    """Saves the passages of a document, ready to be searched."""
    document.pages = len(pages)
    excerpts = split(pages)
    vectors = llm.embed([f"{one.heading}\n{one.text}" for one in excerpts])
    db.add_all(
        Passage(
            document_id=document.id,
            page=one.page,
            heading=one.heading,
            text=one.text,
            embedding=vector,
        )
        for one, vector in zip(excerpts, vectors, strict=True)
    )
    db.commit()


def copy(db: Session, document: Document) -> bool:
    """Bidders for one tender upload the same files. Each file is read only once."""
    same = (Document.sha256 == document.sha256) & (Document.status == "ready")
    known = db.scalar(select(Document).where(same).limit(1))
    if known is None:
        return False
    for table, columns in (
        (Passage, ["page", "heading", "text", "embedding"]),
        (Finding, ["topic", "answer", "page", "quote"]),
    ):
        rows = select(literal(document.id), *(getattr(table, column) for column in columns))
        rows = rows.where(table.document_id == known.id)
        db.execute(insert(table).from_select(["document_id", *columns], rows))
    document.pages = known.pages
    return True


def read(db: Session, document: Document) -> None:
    if not document.pages and copy(db, document):
        return
    if not document.pages:
        index(db, document, read_pages(document.content))
    known = set(db.scalars(select(Finding.topic).where(Finding.document_id == document.id)))
    for topic in TOPICS:
        if topic.key not in known:
            db.add(look_up(db, document.id, topic))
            document.touched_at = func.now()
            db.commit()  # The website shows every answer as soon as it is there.


def read_next(db: Session) -> bool:
    document = claim(db)
    if document is None:
        return False
    log.info("Reading %s", document.id)
    try:
        read(db, document)
        document.status = "ready"
    except Unreadable as error:
        document.status = "failed"
        document.problem = str(error)
    except OpenAIError as error:
        db.rollback()
        log.warning("The model failed: %s", error)
        document.status = "waiting" if document.attempts < ATTEMPTS else "failed"
        document.problem = "model"
    except Exception:
        db.rollback()
        log.exception("Document %s cannot be read", document.id)
        document.status = "failed"
        document.problem = "broken"
    db.commit()
    return True


def forget_old_documents(db: Session) -> None:
    closed = select(Tender.id).where(Tender.last_deadline < func.now() - KEEP)
    db.execute(delete(Document).where(Document.tender_id.in_(closed)))
    db.commit()


def tidy_up(db: Session) -> None:
    forget_old_documents(db)
    alerts.forget_unconfirmed(db)
    if settings.smtp_url:
        alerts.send_news(db)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    next_round = 0.0
    while True:
        busy = False
        try:
            with Session(engine) as db:
                busy = settings.has_model and read_next(db)
                if time.monotonic() > next_round:
                    next_round = time.monotonic() + ROUND
                    tidy_up(db)
        except Exception:
            log.exception("This did not work, going on with the rest")
        if not busy:
            time.sleep(2)


if __name__ == "__main__":
    main()
