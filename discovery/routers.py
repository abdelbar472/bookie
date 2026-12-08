"""Aggregate router for the standalone discovery service."""

from fastapi import APIRouter

from .events import status as events_status
from .rag.routers import router as rag_router
from .recommend.routers import router as recommend_router
from .search.routers import router as search_router

router = APIRouter(prefix="/api/v1/discovery", tags=["discovery"])


@router.get("/events/status")
async def get_events_status() -> dict:
    """Kafka consumer state and processed event counts."""
    return events_status()


router.include_router(search_router)
router.include_router(recommend_router)
router.include_router(rag_router)


__all__ = ["router"]
