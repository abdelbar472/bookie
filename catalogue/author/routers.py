"""HTTP routes for authors."""

from fastapi import APIRouter, Depends, HTTPException, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from .. import services
from ..config import settings
from ..database import require_database
from ..schemas import (
    AuthorListResponse,
    AuthorOut,
    AuthorSearchResponse,
    ResolveAuthorRequest,
    ResolveAuthorResponse,
)

router = APIRouter(prefix="/authors", tags=["catalogue-authors"])


@router.get("", response_model=AuthorListResponse)
async def list_authors(
    limit: int = Query(settings.DEFAULT_SEARCH_LIMIT, ge=1, le=settings.MAX_SEARCH_LIMIT),
    skip: int = Query(0, ge=0),
    language: str | None = None,
    book_id: str | None = None,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    return await services.list_authors(db, limit, skip, language, book_id)


@router.get("/search", response_model=AuthorSearchResponse)
async def search_authors(
    q: str = Query(..., min_length=1),
    limit: int = Query(settings.DEFAULT_SEARCH_LIMIT, ge=1, le=settings.MAX_SEARCH_LIMIT),
    language: str | None = None,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Search OpenLibrary/Wikipedia for authors, then store authors and their books."""
    return await services.search_authors(db, q, limit, language)


@router.post("/resolve", response_model=ResolveAuthorResponse)
async def resolve_author(
    payload: ResolveAuthorRequest,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Resolve one author and ingest their books."""
    return await services.resolve_author(db, payload.name)


@router.get("/{author_id}", response_model=AuthorOut)
async def get_author(
    author_id: str,
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    doc = await services.get_author(db, author_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Author not found")
    return doc
