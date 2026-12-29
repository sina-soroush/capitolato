from collections.abc import Iterator

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from app.config import settings


def connect(url: str) -> Engine:
    return create_engine(url, pool_pre_ping=True, connect_args={"options": "-c timezone=utc"})


engine = connect(settings.database_url)


def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
