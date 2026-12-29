import asyncio

import httpx2
from alembic import command

from app import db
from app.main import app


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_migrations_match_the_models(alembic_config, engine):
    command.check(alembic_config)


def test_many_visitors_at_once(engine, monkeypatch):
    monkeypatch.setattr(db, "engine", engine)

    async def visit():
        connection = httpx2.ASGITransport(app)
        async with httpx2.AsyncClient(transport=connection, base_url="http://api") as client:
            return await asyncio.gather(*(client.get("/api/v1/overview") for _ in range(100)))

    assert {answer.status_code for answer in asyncio.run(visit())} == {200}
