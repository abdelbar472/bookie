"""HTTP routes for books."""

from fastapi import APIRouter, Depends, HTTPException, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from .. import services
from ..config import settings
from ..database import require_database
from ..schemas import (
    BookListResponse,
    BookOut,
    BookSearchResponse,
    IngestRequest,
    IngestResponse,
)

router = APIRouter(prefix="/books", tags=["catalogue-books"])


@router.get("", response_model=BookListResponse)
async def list_books(
    limit: int = Query(settings.DEFAULT_SEARCH_LIMIT, ge=1, le=settings.MAX_SEARCH_LIMIT),
    skip: int = Query(0, ge=0),
    language: str | None = None,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    return await services.list_books(db, limit, skip, language)


@router.get("/search", response_model=BookSearchResponse)
async def search_books(
    q: str = Query(..., min_length=1),
    limit: int = Query(settings.DEFAULT_SEARCH_LIMIT, ge=1, le=settings.MAX_SEARCH_LIMIT),
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Search all external sources, store the results, then search MongoDB."""
    return await services.search_books(db, q, limit)


@router.post("/ingest", response_model=IngestResponse)
async def ingest_books(
    payload: IngestRequest,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Fetch books for a query and upsert them into MongoDB."""
    return await services.ingest_books(db, payload.query, payload.limit)


@router.get("/{book_id}", response_model=BookOut)
async def get_book(
    book_id: str,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    doc = await services.get_book(db, book_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Book not found")
    return doc
