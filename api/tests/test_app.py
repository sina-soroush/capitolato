from alembic import command


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_migrations_match_the_models(alembic_config, engine):
    command.check(alembic_config)
