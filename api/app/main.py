from fastapi import FastAPI
from sqlalchemy import select

from app import alerts, assistant, documents, evaluation, tenders
from app.db import Db

app = FastAPI(title="Capitolato API", version="0.2.0")
app.include_router(tenders.router)
app.include_router(documents.router)
app.include_router(assistant.router)
app.include_router(alerts.router)
app.include_router(evaluation.router)


@app.get("/health", include_in_schema=False)
def health(db: Db) -> dict[str, str]:
    db.execute(select(1))
    return {"status": "ok"}
