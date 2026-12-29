from fastapi import FastAPI
from sqlalchemy import select

from app.db import Db
from app.tenders import router

app = FastAPI(title="Capitolato API", version="0.1.0")
app.include_router(router)


@app.get("/health", include_in_schema=False)
def health(db: Db) -> dict[str, str]:
    db.execute(select(1))
    return {"status": "ok"}
