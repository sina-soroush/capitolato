from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import select

from app import alerts, assistant, documents, evaluation, mcp_server, tenders
from app.db import Db


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    async with mcp_server.server.session_manager.run():
        yield


app = FastAPI(title="Capitolato API", version="0.2.0", lifespan=lifespan)
app.include_router(tenders.router)
app.include_router(documents.router)
app.include_router(assistant.router)
app.include_router(alerts.router)
app.include_router(evaluation.router)
app.routes.extend(mcp_server.http.routes)


@app.get("/health", include_in_schema=False)
def health(db: Db) -> dict[str, str]:
    db.execute(select(1))
    return {"status": "ok"}
