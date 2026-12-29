"""Emails about new tenders that fit a saved search."""

import logging
from datetime import timedelta
from decimal import Decimal
from functools import partial
from smtplib import SMTPRecipientsRefused
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import mail
from app.config import settings
from app.db import Db
from app.limits import PerHour
from app.models import Alert, Import, Tender
from app.regions import NAME, ROME
from app.schemas import Filters, FromRow, Kind
from app.tenders import count, find, get_now, matching, within_value

log = logging.getLogger(__name__)

UNCONFIRMED = timedelta(days=3)
WAITING = 3
LISTED = 20

KINDS = {
    "it": {
        Kind.DEVELOPMENT: "sviluppo software",
        Kind.SUPPORT: "assistenza e manutenzione",
        Kind.CONSULTING: "consulenza informatica",
        Kind.SOFTWARE: "licenze software e SaaS",
        Kind.SYSTEMS: "server e reti",
        Kind.DATA: "dati e digitalizzazione",
        Kind.SERVICES: "servizi informatici vari",
    },
    "en": {
        Kind.DEVELOPMENT: "software development",
        Kind.SUPPORT: "support and maintenance",
        Kind.CONSULTING: "IT consulting",
        Kind.SOFTWARE: "software licences and SaaS",
        Kind.SYSTEMS: "servers and networks",
        Kind.DATA: "data and digitisation",
        Kind.SERVICES: "general IT services",
    },
}

TEXT = {
    "it": {
        "everything": "tutte le gare informatiche",
        "from": "da {}",
        "to": "fino a {}",
        "time": "almeno {} giorni di tempo",
        "within": "scadenza entro {} giorni",
        "confirm subject": "Conferma gli avvisi di Capitolato",
        "confirm": """\
Hai chiesto un'email quando esce una nuova gara per questa ricerca:

{search}

Per riceverle apri questa pagina e attiva gli avvisi, entro 3 giorni:
{page}

Se non l'hai chiesto tu, ignora questa email. Senza conferma non ne arrivano altre.
""",
        "one": "Una nuova gara: {search}",
        "many": "{total} nuove gare: {search}",
        "no value": "importo non indicato",
        "closes": "scade il {:%d/%m/%Y alle %H:%M}",
        "more": "Altre {}",
        "stop": "Per non ricevere più queste email:",
    },
    "en": {
        "everything": "all IT tenders",
        "from": "from {}",
        "to": "up to {}",
        "time": "at least {} days left",
        "within": "closing within {} days",
        "confirm subject": "Confirm your Capitolato alerts",
        "confirm": """\
You asked for an email when a new tender fits this search:

{search}

To receive them, open this page and turn the alerts on, within 3 days:
{page}

If this was not you, ignore this email. Without your confirmation no more will come.
""",
        "one": "One new tender: {search}",
        "many": "{total} new tenders: {search}",
        "no value": "value not stated",
        "closes": "closes on {:%d/%m/%Y at %H:%M}",
        "more": "{} more",
        "stop": "To stop these emails:",
    },
}

router = APIRouter(prefix="/api/v1", tags=["alerts"])
new_alerts = PerHour(10)


class NewAlert(BaseModel):
    email: EmailStr
    language: Literal["it", "en"]
    filters: Filters


class AlertDetail(FromRow):
    filters: Filters
    confirmed: bool


def get_alert(alert_id: UUID, db: Db) -> Alert:
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(404, "There is no such alert")
    return alert


Known = Annotated[Alert, Depends(get_alert)]


@router.post(
    "/alerts",
    status_code=202,
    dependencies=[Depends(new_alerts)],
    responses={
        502: {"description": "The email could not be sent"},
        503: {"description": "No mail server is set up"},
    },
)
def create(wanted: NewAlert, db: Db) -> None:
    """Sends a link to the address. Nothing else goes there until somebody confirms."""
    if not settings.smtp_url:
        raise HTTPException(503, "No mail server is set up")
    email = wanted.email.lower()
    waiting = select(func.count()).where(Alert.email == email, Alert.confirmed_at.is_(None))
    if db.scalar(waiting) >= WAITING:
        return  # Nobody can fill somebody else's inbox with this form.
    alert = Alert(
        id=uuid4(),
        email=email,
        language=wanted.language,
        filters=wanted.filters.model_dump(mode="json", exclude_defaults=True),
    )
    text = TEXT[alert.language]
    message = text["confirm"].format(search=in_words(alert), page=page_of(alert))
    try:
        mail.send(email, text["confirm subject"], message)
    except OSError as error:
        log.warning("The email was not sent: %s", error)
        raise HTTPException(502, "The email could not be sent") from error
    db.add(alert)
    db.commit()


@router.get("/alerts/{alert_id}", response_model=AlertDetail)
def show(alert: Known):
    return alert


# Not a GET, because mail scanners open every link before a person does.
@router.post("/alerts/{alert_id}/confirm", status_code=204)
def confirm(alert: Known, db: Db) -> None:
    alert.confirmed_at = alert.confirmed_at or func.now()
    same = [Alert.email == alert.email, Alert.filters == alert.filters, Alert.id != alert.id]
    db.execute(delete(Alert).where(*same))
    db.commit()


@router.delete("/alerts/{alert_id}", status_code=204)
@router.post("/alerts/{alert_id}/stop", status_code=204)  # For mail programs, see RFC 8058.
def stop(alert: Known, db: Db) -> None:
    db.delete(alert)
    db.commit()


def forget_unconfirmed(db: Session) -> None:
    old = Alert.confirmed_at.is_(None) & (Alert.created_at < func.now() - UNCONFIRMED)
    db.execute(delete(Alert).where(old))
    db.commit()


def send_news(db: Session) -> None:
    """After an import, one email for every alert that has something new."""
    imported_at = db.scalar(select(func.max(Import.finished_at)))
    due = Alert.confirmed_at.is_not(None) & (Alert.checked_at < imported_at)
    for id in db.scalars(select(Alert.id).where(due)).all():
        same = select(Alert).where(Alert.id == id, due).with_for_update(skip_locked=True)
        alert = db.scalar(same)
        if alert is None:
            continue
        try:
            tell(db, alert)
        except SMTPRecipientsRefused:
            log.warning("The address of alert %s does not work", id)
        except OSError as error:
            db.rollback()
            log.warning("The mail server does not work, next try later: %s", error)
            return
        alert.checked_at = imported_at
        db.commit()


def tell(db: Session, alert: Alert) -> None:
    now = get_now()
    filters = Filters(**alert.filters)
    news = within_value(matching(now, filters), filters).where(Tender.added_at > alert.checked_at)
    total = count(db, news)
    if total == 0:
        return
    text = TEXT[alert.language]
    tenders = db.scalars(find(now, news).limit(LISTED))
    parts = [_describe(tender, alert.language) for tender in tenders]
    if total > LISTED:
        more = text["more"].format(total - LISTED)
        parts.append(f"{more}: {settings.site_url}{filters.address or '/'}")
    parts.append(f"{text['stop']}\n{page_of(alert)}\n")
    subject = text["one" if total == 1 else "many"].format(total=total, search=in_words(alert))
    mail.send(
        alert.email,
        subject,
        "\n\n".join(parts),
        {
            "List-Unsubscribe": f"<{settings.site_url}/api/v1/alerts/{alert.id}/stop>",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
    )


def page_of(alert: Alert) -> str:
    return f"{settings.site_url}/alert/{alert.id}"


def in_words(alert: Alert) -> str:
    text = TEXT[alert.language]
    euros = partial(_euros, language=alert.language)
    filters = Filters(**alert.filters)
    parts = [
        KINDS[alert.language][filters.kind] if filters.kind else "",
        NAME.get(filters.region, ""),
        text["from"].format(euros(filters.min_value)) if filters.min_value else "",
        text["to"].format(euros(filters.max_value)) if filters.max_value else "",
        text["time"].format(filters.min_days) if filters.min_days else "",
        text["within"].format(filters.max_days) if filters.max_days is not None else "",
        f'"{filters.q}"' if filters.q else "",
    ]
    return ", ".join(part for part in parts if part) or text["everything"]


def _describe(tender: Tender, language: str) -> str:
    text = TEXT[language]
    value = _euros(tender.value, language) if tender.value else text["no value"]
    closes = text["closes"].format(tender.closes_at.astimezone(ROME))
    address = f"{settings.site_url}/tender/{tender.id}"
    return f"{tender.title}\n{tender.buyer}\n{value}, {closes}\n{address}"


def _euros(value: Decimal, language: str) -> str:
    amount = f"{value:,.0f}"
    return f"€{amount}" if language == "en" else f"{amount.replace(',', '.')} €"
