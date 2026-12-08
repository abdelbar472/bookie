"""Aggregate router for the standalone catalogue service."""

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from . import services
from .author.routers import router as author_router
from .book.routers import router as book_router
from .config import settings
from .database import require_database
from .schemas import CrossSearchResponse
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


router.include_router(book_router)
router.include_router(author_router)
router.include_router(series_router)
router.include_router(sources_router)


__all__ = ["router"]
