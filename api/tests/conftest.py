from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, make_url, text
from sqlalchemy.orm import Session

from app import llm
from app.config import settings
from app.db import connect, get_session
from app.main import app
from app.models import Lot, Tender
from app.tenders import get_now
from tests.fakes import FakeModel

NOW = datetime(2026, 12, 29, 15, tzinfo=UTC)


@pytest.fixture(autouse=True)
def nothing_set_up(monkeypatch):
    """The tests do not depend on your .env. They set up what they need themselves."""
    monkeypatch.setattr(settings, "site_url", "http://localhost:5173")
    monkeypatch.setattr(settings, "smtp_url", "")
    monkeypatch.setattr(settings, "llm_url", "")


@pytest.fixture(scope="session")
def alembic_config():
    """Points Alembic at an empty database that only the tests use."""
    url = make_url(settings.database_url)
    test_url = url.set(database=f"{url.database}_test")
    server = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with server.connect() as connection:
        connection.execute(text(f'drop database if exists "{test_url.database}" with (force)'))
        connection.execute(text(f'create database "{test_url.database}"'))
    server.dispose()
    settings.database_url = test_url.render_as_string(hide_password=False)
    return Config("alembic.ini")


@pytest.fixture(scope="session")
def engine(alembic_config):
    command.upgrade(alembic_config, "head")
    engine = connect(settings.database_url)
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint") as session:
            yield session
        transaction.rollback()


@pytest.fixture
def client(db):
    app.dependency_overrides[get_session] = lambda: db
    app.dependency_overrides[get_now] = lambda: NOW
    yield TestClient(app, client=(uuid4().hex, 0))  # A new visitor, for the limits per hour.
    app.dependency_overrides.clear()


@pytest.fixture
def model(monkeypatch):
    fake = FakeModel()
    monkeypatch.setattr(llm, "_client", fake.client)
    for name in ("llm_url", "llm_model", "embedding_model"):
        monkeypatch.setattr(settings, name, "fake")
    return fake


@pytest.fixture
def add(db):
    """Saves a tender that closes in ten days, with any field changed."""

    def add(*, days=10, last_days=None, lots=(), **values):
        first = NOW + timedelta(days=days)
        tender = Tender(
            **{
                "id": uuid4(),
                "publication_number": f"{db.query(Tender).count() + 1}-2026",
                "published_on": date(2026, 12, 20),
                "title": "Sviluppo del portale dei servizi",
                "official_title": "SVILUPPO DEL PORTALE DEI SERVIZI",
                "buyer": "Comune di Pavia",
                "city": "Pavia",
                "kind": "development",
                "cpv_codes": ["72000000"],
                "regions": ["ITC4"],
                "value": 100_000,
                "currency": "EUR",
                "first_deadline": first,
                "last_deadline": NOW + timedelta(days=last_days) if last_days else first,
                "lots": [Lot(number=i, **lot) for i, lot in enumerate(lots, 1)],
                **values,
            }
        )
        db.add(tender)
        db.flush()
        db.expire_all()
        return tender

    return add
