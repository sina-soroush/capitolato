from collections.abc import AsyncIterator
from typing import Annotated

from anyio import CapacityLimiter
from fastapi import Depends
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from app.config import settings

CONNECTIONS = 15


def connect(url: str) -> Engine:
    return create_engine(
        url,
        pool_size=CONNECTIONS,
        pool_pre_ping=True,
        connect_args={"options": "-c timezone=utc"},
    )


engine = connect(settings.database_url)

# Requests wait for their connection here, not in a thread. Otherwise, under load, all threads
# wait for a connection while the requests that have one wait for a thread.
turns = CapacityLimiter(CONNECTIONS)


async def get_session() -> AsyncIterator[Session]:
    async with turns:
        session = Session(engine)
        try:
            yield session
        finally:
            await run_in_threadpool(session.close)


Db = Annotated[Session, Depends(get_session)]
