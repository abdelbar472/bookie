"""User vector creation and book recommendation routes."""

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from ..database import require_database
from ..schemas import (
    RecommendationResponse,
    UserVectorRequest,
    UserVectorResponse,
)
from ..vector import recommend_books, require_qdrant, upsert_user_vector

router = APIRouter(prefix="/vectors", tags=["discovery-recommend"])


@router.post("/users", response_model=UserVectorResponse)
async def create_user_vector(
    payload: UserVectorRequest,
    db: AsyncIOMotorDatabase = Depends(require_database),
    _: object = Depends(require_qdrant),
):
    """Build a user vector from liked MongoDB books and/or a free-text profile."""
    return await upsert_user_vector(
        db,
        payload.user_id,
        payload.liked_book_ids,
        payload.profile_text,
    )


@router.get("/recommendations", response_model=RecommendationResponse)
async def recommendations(
    user_id: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=50),
    _: object = Depends(require_qdrant),
):
    """Recommend books near a stored user vector, excluding already-liked books."""
    items = await recommend_books(user_id, limit)
    return {"user_id": user_id, "count": len(items), "items": items}


__all__ = ["router"]
