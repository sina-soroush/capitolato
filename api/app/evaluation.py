from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

RESULTS = Path(__file__).parents[1] / "evals" / "results.json"

router = APIRouter(prefix="/api/v1", tags=["evaluation"])


@router.get("/evaluation", responses={404: {"description": "There are no results yet"}})
def get_evaluation() -> FileResponse:
    """What evals/run.py measured the last time."""
    if not RESULTS.exists():
        raise HTTPException(404, "There are no results yet")
    return FileResponse(RESULTS, media_type="application/json")
