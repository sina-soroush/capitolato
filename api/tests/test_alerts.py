import re
import smtplib
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app import alerts, mail
from app.config import settings
from app.models import Alert, Import
from tests.conftest import NOW

EMAIL = "lucia@example.com"


@pytest.fixture
def inbox(monkeypatch):
    """Everything that was sent. Set inbox.problem to make the mail server fail."""

    class Inbox(list):
        problem = None

        def __call__(self, *_args, **_options):
            return self

        def __enter__(self):
            if isinstance(self.problem, ConnectionError):
                raise self.problem
            return self

        def __exit__(self, *_error):
            return None

        def send_message(self, message):
            if self.problem:
                raise self.problem
            self.append(message)

    inbox = Inbox()
    monkeypatch.setattr(mail.smtplib, "SMTP", inbox)
    monkeypatch.setattr(settings, "smtp_url", "smtp://mail:1025")
    monkeypatch.setattr(alerts, "get_now", lambda: NOW)
    return inbox


@pytest.fixture
def create(client):
    def create(email=EMAIL, language="it", **filters):
        wanted = {"email": email, "language": language, "filters": filters}
        return client.post("/api/v1/alerts", json=wanted)

    return create


@pytest.fixture
def alert(create, inbox, client, db):
    """A confirmed alert for software development in Lombardia, from an hour ago."""
    create(kind="development", region="ITC4")
    alert = db.scalar(select(Alert))
    client.post(f"/api/v1/alerts/{alert.id}/confirm")
    alert.checked_at = NOW - timedelta(hours=1)
    db.commit()
    inbox.clear()
    return alert


@pytest.fixture
def imported(db):
    def imported(at=NOW):
        db.add(Import(finished_at=at, found=1, added=1, changed=0, skipped=0))
        db.commit()

    return imported


def text(message):
    return message.get_content()


def test_a_new_alert_has_to_be_confirmed(create, inbox, client, db):
    assert (
        create(kind="development", max_value=500_000, min_days=14, q=" cloud ").status_code == 202
    )

    [message] = inbox
    alert = db.scalar(select(Alert))
    assert (message["To"], message["Subject"]) == (EMAIL, "Conferma gli avvisi di Capitolato")
    assert "\nsviluppo software, fino a 500.000 €, almeno 14 giorni di tempo" in text(message)
    assert f"http://localhost:5173/alert/{alert.id}\n" in text(message)

    address = f"/api/v1/alerts/{alert.id}"
    shown = client.get(address).json()
    assert shown["confirmed"] is False
    assert (shown["filters"]["q"], shown["filters"]["max_value"]) == ("cloud", "500000")

    assert client.post(f"{address}/confirm").status_code == 204
    assert client.get(address).json()["confirmed"] is True


def test_the_same_search_is_confirmed_only_once(create, inbox, client, db):
    for region in ("ITC1", "ITC1", "ITC4"):
        create(region=region)
    first, second, other = db.scalars(select(Alert.id).order_by(Alert.created_at, Alert.id)).all()
    page = re.search(r"/alert/(\S+)", text(inbox[1]))[1]
    client.post(f"/api/v1/alerts/{page}/confirm")
    left = {alert.filters["region"] for alert in db.scalars(select(Alert))}
    assert (left, db.scalar(select(func.count(Alert.id)))) == ({"ITC1", "ITC4"}, 2)
    assert {first, second, other} > set(db.scalars(select(Alert.id)))


def test_nobody_can_fill_an_inbox(create, inbox):
    codes = {create(email=email).status_code for email in [EMAIL, EMAIL.upper()] * 3}
    assert codes == {202}
    assert len(inbox) == alerts.WAITING


@pytest.mark.parametrize("email", ["lucia", "lucia@", "a@example.com, b@example.com", "a\n@b.it"])
def test_the_address_has_to_be_one_address(create, inbox, email):
    assert create(email=email).status_code == 422
    assert inbox == []


def test_nothing_is_saved_when_the_email_cannot_be_sent(create, inbox, db):
    inbox.problem = ConnectionRefusedError()
    assert create().status_code == 502
    assert db.scalar(select(func.count(Alert.id))) == 0


def test_without_a_mail_server_there_are_no_alerts(create, client):
    assert create().status_code == 503
    assert client.get("/api/v1/overview").json()["alerts"] is False


def test_one_email_for_everything_new(alert, add, imported, inbox, db):
    add(title="Portale", added_at=NOW, value=942_600, lots=[{}, {}])
    add(title="Vecchia", added_at=NOW - timedelta(days=2))
    add(title="Altrove", added_at=NOW, regions=["ITI4"])
    add(title="Chiusa", added_at=NOW, days=-1)
    add(title="App", added_at=NOW, value=None, days=3)
    imported()

    alerts.send_news(db)
    alerts.send_news(db)

    [message] = inbox
    assert message["Subject"] == "2 nuove gare: sviluppo software, Lombardia"
    assert message["List-Unsubscribe"] == f"<http://localhost:5173/api/v1/alerts/{alert.id}/stop>"
    assert re.sub(r"/tender/\S+", "/tender/id", text(message)) == (
        "App\nComune di Pavia\nimporto non indicato, scade il 01/01/2027 alle 16:00\n"
        "http://localhost:5173/tender/id\n\n"
        "Portale\nComune di Pavia\n942.600 €, scade il 08/01/2027 alle 16:00\n"
        "http://localhost:5173/tender/id\n\n"
        "Per non ricevere più queste email:\n"
        f"http://localhost:5173/alert/{alert.id}\n"
    )


def test_a_long_list_ends_with_a_link(alert, add, imported, inbox, db):
    for _ in range(alerts.LISTED + 2):
        add(added_at=NOW)
    imported()
    alerts.send_news(db)
    link = "Altre 2: http://localhost:5173/?kind=development&region=ITC4"
    assert link in text(inbox[0])


def test_no_email_without_news(alert, add, imported, inbox, db):
    add(added_at=NOW, kind="support")
    imported()
    alerts.send_news(db)
    assert inbox == []
    assert alert.checked_at == NOW


def test_news_wait_until_the_mail_server_works_again(alert, add, imported, inbox, db):
    add(added_at=NOW)
    imported()
    inbox.problem = ConnectionRefusedError()
    alerts.send_news(db)
    assert inbox == []
    inbox.problem = None
    alerts.send_news(db)
    assert len(inbox) == 1


def test_one_wrong_address_does_not_stop_the_others(alert, add, imported, inbox, db):
    add(added_at=NOW)
    imported()
    inbox.problem = smtplib.SMTPRecipientsRefused({EMAIL: (550, b"unknown")})
    alerts.send_news(db)
    assert alert.checked_at == NOW


def test_an_unconfirmed_alert_gets_nothing_and_disappears(create, add, imported, inbox, db):
    create()
    alert = db.scalar(select(Alert))
    alert.checked_at = NOW - timedelta(hours=1)
    add(added_at=NOW)
    imported()
    alerts.send_news(db)
    assert len(inbox) == 1  # Only the question whether it is wanted.

    alerts.forget_unconfirmed(db)
    assert db.scalar(select(func.count(Alert.id))) == 1
    alert.created_at = func.now() - alerts.UNCONFIRMED - timedelta(seconds=1)
    db.commit()
    alerts.forget_unconfirmed(db)
    assert db.scalar(select(func.count(Alert.id))) == 0


def test_alerts_stop_on_the_website_and_in_the_mail_program(alert, client):
    one_click = {"List-Unsubscribe": "One-Click"}
    assert client.post(f"/api/v1/alerts/{alert.id}/stop", data=one_click).status_code == 204
    assert client.get(f"/api/v1/alerts/{alert.id}").status_code == 404
    assert client.delete(f"/api/v1/alerts/{uuid4()}").status_code == 404


def test_english_and_every_search_in_words(create, inbox):
    create(language="en", min_value=1000, max_days=30, region="ITC1", kind="data")
    create(language="en")
    assert "\ndata and digitisation, Piemonte, from €1,000, closing within 30 days\n" in text(
        inbox[0]
    )
    assert "\nall IT tenders\n" in text(inbox[1])
