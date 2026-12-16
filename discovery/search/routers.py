"""Book embedding / reindex and semantic search routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status, Request
from motor.motor_asyncio import AsyncIOMotorDatabase

from ..database import require_database
from ..rate_limit import reindex_limiter, search_limiter
from ..schemas import (
    SemanticSearchResponse,
    VectorReindexRequest,
    VectorReindexResponse,
)
from ..vector import reindex_books, require_qdrant, search_books_semantic

router = APIRouter(prefix="/vectors", tags=["discovery-search"])


@router.post("/books/reindex", response_model=VectorReindexResponse)
async def reindex_books_endpoint(
    request: Request,
    payload: VectorReindexRequest,
    db: AsyncIOMotorDatabase = Depends(require_database),
    _: object = Depends(require_qdrant),
):
    """Embed catalogue books from MongoDB and upsert them into Qdrant."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"reindex:{client_ip}"
    if not reindex_limiter.allow(key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Try again later.",
        )
    return await reindex_books(db, payload.limit)


@router.get("/books/search", response_model=SemanticSearchResponse)
async def semantic_search(
    request: Request,
    q: str = Query(..., min_length=1, description="Natural-language query (Arabic or English)"),
    limit: int = Query(5, ge=1, le=50),
    language: str | None = Query(None, description="Optional filter, e.g. ar or en"),
    _: object = Depends(require_qdrant),
):
    """Find books semantically similar to a query."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"search:{client_ip}"
    if not search_limiter.allow(key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Try again later.",
        )
    items = await search_books_semantic(q, limit, language)
    return {"query": q, "count": len(items), "items": items}


__all__ = ["router"]
