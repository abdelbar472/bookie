"""HTTP routes for the reading module."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..database import get_session
from ..integrations import assert_book_exists
from ..security import get_current_user_id
from .schemas import (
    EditionCreateRequest,
    EditionResponse,
    ProgressResponse,
    ProgressUpsertRequest,
    QuoteCreateRequest,
    QuoteListResponse,
    QuoteResponse,
    RecommendationResponse,
)
from .services import (
    create_edition,
    create_quote,
    delete_quote,
    get_editions_for_book,
    get_popular_isbns,
    get_progress,
    get_recommendations_for_user,
    list_book_quotes,
    list_user_progress,
    list_user_quotes,
    record_view,
    upsert_progress,
)

router = APIRouter(prefix="/reading", tags=["reading"])


# ---------------------------------------------------------------------------
# Progress
# ---------------------------------------------------------------------------

@router.get("/progress/me", response_model=list[ProgressResponse])
async def list_my_progress_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    items, _ = await list_user_progress(session, current_user_id, skip=skip, limit=limit)
    return items


@router.get("/progress/users/{user_id}", response_model=list[ProgressResponse])
async def list_user_progress_route(
    user_id: UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    session = Depends(get_session),
):
    """Public reading progress for a reader's profile."""
    items, _ = await list_user_progress(session, user_id, skip=skip, limit=limit)
    return items


@router.put("/progress/{isbn}", response_model=ProgressResponse)
async def upsert_progress_route(
    isbn: str,
    payload: ProgressUpsertRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    try:
        await assert_book_exists(isbn)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return await upsert_progress(session, current_user_id, isbn, payload)


@router.get("/progress/{isbn}", response_model=ProgressResponse)
async def get_progress_route(
    isbn: str,
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    row = await get_progress(session, current_user_id, isbn)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Progress not found")
    return row


# ---------------------------------------------------------------------------
# Quotes
# ---------------------------------------------------------------------------

@router.post("/quotes", response_model=QuoteResponse, status_code=status.HTTP_201_CREATED)
async def create_quote_route(
    payload: QuoteCreateRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    try:
        await assert_book_exists(payload.isbn)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return await create_quote(session, current_user_id, payload)


@router.get("/books/{isbn}/quotes", response_model=QuoteListResponse)
async def list_book_quotes_route(
    isbn: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    session = Depends(get_session),
):
    items, total = await list_book_quotes(session, isbn, skip=skip, limit=limit)
    return QuoteListResponse(items=items, total=total)


@router.get("/quotes/me", response_model=QuoteListResponse)
async def list_my_quotes_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    items, total = await list_user_quotes(session, current_user_id, skip=skip, limit=limit)
    return QuoteListResponse(items=items, total=total)


@router.delete("/quotes/{quote_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_quote_route(
    quote_id: UUID,
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    removed = await delete_quote(session, quote_id, current_user_id)
    if not removed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quote not found")


# ---------------------------------------------------------------------------
# Editions
# ---------------------------------------------------------------------------

@router.post("/editions", response_model=EditionResponse, status_code=status.HTTP_201_CREATED)
async def create_edition_route(
    payload: EditionCreateRequest,
    session = Depends(get_session),
):
    try:
        return await create_edition(session, payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))


@router.get("/books/{isbn}/editions", response_model=list[EditionResponse])
async def list_editions_route(
    isbn: str,
    session = Depends(get_session),
):
    return await get_editions_for_book(session, isbn)


# ---------------------------------------------------------------------------
# Book views (recommendation signal)
# ---------------------------------------------------------------------------

@router.post("/view/{isbn}", status_code=status.HTTP_204_NO_CONTENT)
async def record_view_route(
    isbn: str,
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    try:
        await assert_book_exists(isbn)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    await record_view(session, current_user_id, isbn)


@router.get("/recommendations", response_model=list[RecommendationResponse])
async def get_recommendations_route(
    limit: int = Query(20, ge=1, le=100),
    current_user_id: UUID = Depends(get_current_user_id),
    session = Depends(get_session),
):
    recommendations = await get_recommendations_for_user(session, current_user_id, limit=limit)
    # Fallback to popular if no personalized results
    if not recommendations:
        recommendations = await get_popular_isbns(session, limit=limit)
    return [
        RecommendationResponse(isbn=isbn, score=score, reason=reason)
        for isbn, score, reason in recommendations
    ]
