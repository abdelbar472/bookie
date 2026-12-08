"""Book embedding / reindex and semantic search routes."""

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from ..database import require_database
from ..schemas import (
    SemanticSearchResponse,
    VectorReindexRequest,
    VectorReindexResponse,
)
from ..vector import reindex_books, require_qdrant, search_books_semantic

router = APIRouter(prefix="/vectors", tags=["discovery-search"])


@router.post("/books/reindex", response_model=VectorReindexResponse)
async def reindex_books_endpoint(
    payload: VectorReindexRequest,
    db: AsyncIOMotorDatabase = Depends(require_database),
    _: object = Depends(require_qdrant),
):
    """Embed catalogue books from MongoDB and upsert them into Qdrant."""
    return await reindex_books(db, payload.limit)


@router.get("/books/search", response_model=SemanticSearchResponse)
async def semantic_search(
    q: str = Query(..., min_length=1, description="Natural-language query (Arabic or English)"),
    limit: int = Query(5, ge=1, le=50),
    language: str | None = Query(None, description="Optional filter, e.g. ar or en"),
    _: object = Depends(require_qdrant),
):
    """Find books semantically similar to a query."""
    items = await search_books_semantic(q, limit, language)
    return {"query": q, "count": len(items), "items": items}


__all__ = ["router"]
