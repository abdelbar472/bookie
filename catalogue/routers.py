"""Aggregate router for the standalone catalogue service."""

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from . import services
from .author.routers import router as author_router
from .book.routers import router as book_router
from .config import settings
from .database import require_database
from .schemas import (
    CrossSearchResponse,
    SitemapAuthorsResponse,
    SitemapBooksResponse,
    SitemapSeriesResponse,
)
from .series.routers import router as series_router
from .sources.routers import router as sources_router

router = APIRouter(prefix="/api/v1/catalogue", tags=["catalogue"])


@router.get("/search", response_model=CrossSearchResponse)
async def search_all(
    q: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=settings.MAX_SEARCH_LIMIT),
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Search books, authors and series in one request."""
    return await services.search_all(db, q, limit)


@router.get("/sitemap/books", response_model=SitemapBooksResponse, tags=["catalogue-seo"])
async def sitemap_books(
    limit: int = Query(1000, ge=1, le=5000),
    skip: int = Query(0, ge=0),
    language: str | None = Query(None, description="Filter by language code, e.g. en or ar"),
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Paginated book list for Next.js sitemap generation."""
    return await services.sitemap_books(db, limit, skip, language)


@router.get("/sitemap/authors", response_model=SitemapAuthorsResponse, tags=["catalogue-seo"])
async def sitemap_authors(
    limit: int = Query(1000, ge=1, le=5000),
    skip: int = Query(0, ge=0),
    language: str | None = Query(None, description="Filter by language code, e.g. en or ar"),
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Paginated author list for Next.js sitemap generation."""
    return await services.sitemap_authors(db, limit, skip, language)


@router.get("/sitemap/series", response_model=SitemapSeriesResponse, tags=["catalogue-seo"])
async def sitemap_series(
    limit: int = Query(1000, ge=1, le=5000),
    skip: int = Query(0, ge=0),
    language: str | None = Query(None, description="Filter by language code, e.g. en or ar"),
    db: AsyncIOMotorDatabase = Depends(require_database),
):
    """Paginated series list for Next.js sitemap generation."""
    return await services.sitemap_series(db, limit, skip, language)


router.include_router(book_router)
router.include_router(author_router)
router.include_router(series_router)
router.include_router(sources_router)


__all__ = ["router"]
