"""HTTP routes for series."""

from fastapi import APIRouter, Depends, HTTPException, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from .. import services
from ..config import settings
from ..database import require_database
from ..schemas import (
    SeriesIngestRequest,
    SeriesIngestResponse,
    SeriesListResponse,
    SeriesOut,
    SeriesSearchResponse,
)

router = APIRouter(prefix="/series", tags=["catalogue-series"])


@router.get("", response_model=SeriesListResponse)
async def list_series(
    limit: int = Query(settings.DEFAULT_SEARCH_LIMIT, ge=1, le=settings.MAX_SEARCH_LIMIT),
    skip: int = Query(0, ge=0),
    language: str | None = None,
    book_id: str | None = None,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    return await services.list_series(db, limit, skip, language, book_id)


@router.get("/search", response_model=SeriesSearchResponse)
async def search_series(
    q: str = Query(..., min_length=1),
    limit: int = Query(settings.DEFAULT_SEARCH_LIMIT, ge=1, le=settings.MAX_SEARCH_LIMIT),
    language: str | None = None,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    return await services.search_series(db, q, limit, language)


@router.post("/ingest", response_model=SeriesIngestResponse)
async def ingest_series(
    payload: SeriesIngestRequest,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Fetch and store books belonging to one series."""
    return await services.ingest_series(db, payload.name, payload.limit)


@router.get("/{series_id}", response_model=SeriesOut)
async def get_series(
    series_id: str,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    doc = await services.get_series(db, series_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Series not found")
    return doc
