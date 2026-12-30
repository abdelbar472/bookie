"""User vector creation and book recommendation routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status, Request
from motor.motor_asyncio import AsyncIOMotorDatabase

from ..database import require_database
from ..rate_limit import recommend_limiter
from ..schemas import (
    RecommendationResponse,
    UserVectorRequest,
    UserVectorResponse,
)
from ..vector import recommend_books, require_qdrant, upsert_user_vector, _get_popular_books
router = APIRouter(prefix="/vectors", tags=["discovery-recommend"])


@router.post("/users", response_model=UserVectorResponse)
async def create_user_vector(
    request: Request,
    payload: UserVectorRequest,
    db: AsyncIOMotorDatabase = Depends(require_database),
    _: object = Depends(require_qdrant),
):
    """Build a user vector from liked MongoDB books and/or a free-text profile."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"user_vector:{client_ip}"
    if not recommend_limiter.allow(key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Try again later.",
        )
    try:
        return await upsert_user_vector(
            db,
            payload.user_id,
            payload.liked_book_ids,
            payload.profile_text,
            payload.book_weights,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get("/recommendations", response_model=RecommendationResponse)
async def recommendations(
    request: Request,
    user_id: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=50),
    _: object = Depends(require_qdrant),
):
    """Recommend books near a stored user vector, excluding already-liked books."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"recommendations:{client_ip}"
    if not recommend_limiter.allow(key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Try again later.",
        )
    try:
        items = await recommend_books(user_id, limit)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return {"user_id": user_id, "count": len(items), "items": items}


@router.get("/recommendations/popular", response_model=RecommendationResponse)
async def recommendations_popular(
    request: Request,
    limit: int = Query(5, ge=1, le=50),
    _: object = Depends(require_qdrant),
):
    """Return popular books as a fallback recommendation list."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"recommendations:popular:{client_ip}"
    if not recommend_limiter.allow(key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Try again later.",
        )
    items = await _get_popular_books(limit)
    return {"user_id": "anonymous", "count": len(items), "items": items}


__all__ = ["router"]
