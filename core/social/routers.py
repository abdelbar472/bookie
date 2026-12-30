from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import schemas as auth_schemas
from ..database import get_session
from ..integrations import assert_book_exists, get_book_details, track_interaction
from ..security import get_current_user_id, get_optional_current_user
from ..user.services import get_profile_summaries
from .schemas import (
    BookSocialStatsResponse,
    LikeResponse,
    RatingResponse,
    RatingUpsertRequest,
    ReviewAuthor,
    ReviewCreateRequest,
    ReviewLikeResponse,
    ReviewListResponse,
    ReviewReplyCreateRequest,
    ReviewResponse,
    ReviewUpdateRequest,
    ShelfCreateRequest,
    ShelfItemCreateRequest,
    ShelfBookItemResponse,
    ShelfBookListResponse,
    ShelfItemListResponse,
    ShelfItemResponse,
    ShelfResponse,
    ShelfUpdateRequest,
)
from .services import (
    add_shelf_item,
    create_review,
    create_review_reply,
    create_shelf,
    delete_review,
    delete_shelf,
    get_book_social_stats,
    get_my_rating,
    get_review_metrics,
    like_book,
    like_review,
    list_book_reviews,
    list_my_shelves,
    get_shelf,
    user_can_access_shelf,
    list_public_shelves,
    list_public_shelves_for_book,
    list_user_reviews,
    list_review_replies,
    list_shelf_items,
    remove_shelf_item,
    unlike_book,
    unlike_review,
    update_review,
    update_shelf,
    upsert_rating,
)

router = APIRouter(prefix="/social", tags=["social"])


async def _review_payload(
    session: AsyncSession,
    items,
    metrics: dict[UUID, dict[str, int]],
) -> list[ReviewResponse]:
    summaries = await get_profile_summaries(session, [item.user_id for item in items])
    payload: list[ReviewResponse] = []
    for item in items:
        counters = metrics.get(item.id, {"likes_count": 0, "replies_count": 0})
        summary = summaries.get(item.user_id)
        author = (
            ReviewAuthor(
                id=summary.id,
                username=summary.username,
                full_name=summary.full_name,
                avatar_url=summary.avatar_url,
            )
            if summary
            else None
        )
        payload.append(
            ReviewResponse(
                id=item.id,
                user_id=item.user_id,
                isbn=item.isbn,
                parent_review_id=item.parent_review_id,
                title=item.title,
                content=item.content,
                likes_count=counters["likes_count"],
                replies_count=counters["replies_count"],
                author=author,
                created_at=item.created_at,
                updated_at=item.updated_at,
            )
        )
    return payload


@router.post("/likes/{isbn}", response_model=LikeResponse, status_code=status.HTTP_201_CREATED)
async def like_book_route(
    isbn: str,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        await assert_book_exists(isbn)
        row = await like_book(session, current_user_id, isbn)
    except ValueError as exc:
        detail = str(exc)
        code = status.HTTP_404_NOT_FOUND if "not found" in detail.lower() else status.HTTP_503_SERVICE_UNAVAILABLE
        raise HTTPException(status_code=code, detail=detail)

    await track_interaction(
        user_id=current_user_id,
        book_id=isbn,
        interaction_type="like",
        value=1.0,
    )

    return row


@router.delete("/likes/{isbn}", status_code=status.HTTP_204_NO_CONTENT)
async def unlike_book_route(
    isbn: str,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    removed = await unlike_book(session, current_user_id, isbn)
    if not removed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Like not found")


@router.put("/ratings/{isbn}", response_model=RatingResponse)
async def upsert_rating_route(
    isbn: str,
    payload: RatingUpsertRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        await assert_book_exists(isbn)
        row = await upsert_rating(session, current_user_id, isbn, payload.rating)
    except ValueError as exc:
        detail = str(exc)
        code = status.HTTP_404_NOT_FOUND if "not found" in detail.lower() else status.HTTP_503_SERVICE_UNAVAILABLE
        raise HTTPException(status_code=code, detail=detail)

    await track_interaction(
        user_id=current_user_id,
        book_id=isbn,
        interaction_type="rating",
        value=float(payload.rating),
    )
    return row


@router.get("/ratings/{isbn}/me", response_model=RatingResponse)
async def get_my_rating_route(
    isbn: str,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    row = await get_my_rating(session, current_user_id, isbn)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rating not found")
    return row


@router.get("/books/{isbn}/stats", response_model=BookSocialStatsResponse)
async def get_book_stats_route(
    isbn: str,
    current_user: auth_schemas.UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    return await get_book_social_stats(session, isbn, current_user.id if current_user else None)


@router.post("/reviews", response_model=ReviewResponse, status_code=status.HTTP_201_CREATED)
async def create_review_route(
    payload: ReviewCreateRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        await assert_book_exists(payload.isbn)
        row = await create_review(
            session,
            current_user_id,
            payload.isbn,
            payload.title,
            payload.content,
        )
    except ValueError as exc:
        detail = str(exc)
        code = status.HTTP_404_NOT_FOUND if "not found" in detail.lower() else status.HTTP_503_SERVICE_UNAVAILABLE
        raise HTTPException(status_code=code, detail=detail)

    await track_interaction(
        user_id=current_user_id,
        book_id=payload.isbn,
        interaction_type="review",
        value=1.0,
    )

    return (await _review_payload(session, [row], {}))[0]


@router.post("/reviews/{review_id}/replies", response_model=ReviewResponse, status_code=status.HTTP_201_CREATED)
async def create_review_reply_route(
    review_id: UUID,
    payload: ReviewReplyCreateRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        row = await create_review_reply(
            session,
            current_user_id,
            review_id,
            payload.title,
            payload.content,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))

    return (await _review_payload(session, [row], {}))[0]


@router.patch("/reviews/{review_id}", response_model=ReviewResponse)
async def update_review_route(
    review_id: UUID,
    payload: ReviewUpdateRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    if payload.title is None and payload.content is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No update fields provided")

    try:
        row = await update_review(
            session,
            current_user_id,
            review_id,
            payload.title,
            payload.content,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))

    metrics = await get_review_metrics(session, [row.id])
    return (await _review_payload(session, [row], metrics))[0]


@router.delete("/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_review_route(
    review_id: UUID,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        await delete_review(session, current_user_id, review_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))


@router.post("/reviews/{review_id}/likes", response_model=ReviewLikeResponse, status_code=status.HTTP_201_CREATED)
async def like_review_route(
    review_id: UUID,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        row = await like_review(session, current_user_id, review_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return row


@router.delete("/reviews/{review_id}/likes", status_code=status.HTTP_204_NO_CONTENT)
async def unlike_review_route(
    review_id: UUID,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    removed = await unlike_review(session, current_user_id, review_id)
    if not removed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Review like not found")


@router.get("/books/{isbn}/reviews", response_model=ReviewListResponse)
async def list_reviews_route(
    isbn: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    _: auth_schemas.UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    items, total = await list_book_reviews(session, isbn, skip=skip, limit=limit)
    metrics = await get_review_metrics(session, [item.id for item in items if item.id is not None])
    return ReviewListResponse(
        items=await _review_payload(session, items, metrics),
        total=total,
    )


@router.get("/reviews/me", response_model=ReviewListResponse)
async def list_my_reviews_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    items, total = await list_user_reviews(session, current_user_id, skip=skip, limit=limit)
    metrics = await get_review_metrics(session, [item.id for item in items if item.id is not None])
    return ReviewListResponse(
        items=await _review_payload(session, items, metrics),
        total=total,
    )


@router.get("/users/{user_id}/reviews", response_model=ReviewListResponse)
async def list_user_public_reviews_route(
    user_id: UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user: auth_schemas.UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    items, total = await list_user_reviews(session, user_id, skip=skip, limit=limit)
    metrics = await get_review_metrics(session, [item.id for item in items if item.id is not None])
    return ReviewListResponse(
        items=await _review_payload(session, items, metrics),
        total=total,
    )


@router.get("/reviews/{review_id}/replies", response_model=ReviewListResponse)
async def list_review_replies_route(
    review_id: UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    _: auth_schemas.UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    try:
        items, total = await list_review_replies(session, review_id, skip=skip, limit=limit)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))

    metrics = await get_review_metrics(session, [item.id for item in items if item.id is not None])
    return ReviewListResponse(
        items=await _review_payload(session, items, metrics),
        total=total,
    )


@router.post("/shelves", response_model=ShelfResponse, status_code=status.HTTP_201_CREATED)
async def create_shelf_route(
    payload: ShelfCreateRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        return await create_shelf(
            session,
            current_user_id,
            payload.name,
            payload.visibility,
            payload.description,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))


@router.get("/shelves/me", response_model=list[ShelfResponse])
async def list_my_shelves_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    items, _ = await list_my_shelves(session, current_user_id, skip=skip, limit=limit)
    return items


@router.get("/shelves/public", response_model=list[ShelfResponse])
async def list_public_shelves_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
):
    items, _ = await list_public_shelves(session, skip=skip, limit=limit)
    return items


@router.get("/books/{isbn}/shelves/public", response_model=list[ShelfResponse])
async def list_public_shelves_for_book_route(
    isbn: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
):
    items, _ = await list_public_shelves_for_book(session, isbn, skip=skip, limit=limit)
    return items


@router.get("/users/{user_id}/shelves", response_model=list[ShelfResponse])
async def list_user_shelves_route(
    user_id: UUID,
    current_user: auth_schemas.UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    items, _ = await list_my_shelves(session, user_id)
    if current_user and current_user.id == user_id:
        return items
    return [s for s in items if s.visibility == "public"]


@router.get("/shelves/{shelf_id}", response_model=ShelfResponse)
async def get_shelf_route(
    shelf_id: UUID,
    current_user: auth_schemas.UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    shelf = await get_shelf(session, shelf_id)
    if not shelf:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shelf not found")
    viewer_id = current_user.id if current_user else None
    if not await user_can_access_shelf(session, user_id=viewer_id, shelf=shelf):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Shelf is private")
    return shelf


@router.patch("/shelves/{shelf_id}", response_model=ShelfResponse)
async def update_shelf_route(
    shelf_id: UUID,
    payload: ShelfUpdateRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    if payload.name is None and payload.description is None and payload.visibility is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No update fields provided")

    try:
        return await update_shelf(
            session,
            current_user_id,
            shelf_id,
            payload.name,
            payload.description,
            payload.visibility,
        )
    except ValueError as exc:
        status_code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_409_CONFLICT
        raise HTTPException(status_code=status_code, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))


@router.delete("/shelves/{shelf_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_shelf_route(
    shelf_id: UUID,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        await delete_shelf(session, current_user_id, shelf_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))


@router.post("/shelves/{shelf_id}/items", response_model=ShelfItemResponse, status_code=status.HTTP_201_CREATED)
async def add_shelf_item_route(
    shelf_id: UUID,
    payload: ShelfItemCreateRequest,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        await assert_book_exists(payload.isbn)
        item = await add_shelf_item(
            session,
            current_user_id,
            shelf_id,
            payload.isbn,
            payload.position,
        )
    except ValueError as exc:
        detail = str(exc)
        lowered = detail.lower()
        if "shelf" in lowered and "not found" in lowered:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)
        if "book" in lowered and "not found" in lowered:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))

    await track_interaction(
        user_id=current_user_id,
        book_id=payload.isbn,
        interaction_type="shelf_add",
        value=1.0,
    )

    return item


@router.get("/shelves/{shelf_id}/items", response_model=ShelfItemListResponse)
async def list_shelf_items_route(
    shelf_id: UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        items, total = await list_shelf_items(session, current_user_id, shelf_id, skip=skip, limit=limit)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    payload = [ShelfItemResponse.model_validate(item) for item in items]
    return ShelfItemListResponse(items=payload, total=total)


@router.get("/shelves/{shelf_id}/books", response_model=ShelfBookListResponse)
async def list_shelf_books_route(
    shelf_id: UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user: auth_schemas.UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    current_user_id = current_user.id if current_user else None
    try:
        items, total = await list_shelf_items(session, current_user_id, shelf_id, skip=skip, limit=limit)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))

    payload: list[ShelfBookItemResponse] = []
    for item in items:
        details = {
            "title": None,
            "year": None,
            "author_id": None,
            "author_name": None,
            "publisher": None,
        }
        try:
            details = await get_book_details(item.isbn) or {}
        except ValueError:
            # Keep shelf listing available even if a book is missing/unreachable.
            details = {}

        payload.append(
            ShelfBookItemResponse(
                id=item.id,
                shelf_id=item.shelf_id,
                isbn=item.isbn,
                position=item.position,
                created_at=item.created_at,
                title=details.get("title"),
                year=details.get("year"),
                author_id=details.get("author_id"),
                author_name=details.get("author_name"),
                publisher=details.get("publisher"),
            )
        )

    return ShelfBookListResponse(items=payload, total=total)


@router.delete("/shelves/{shelf_id}/items/{isbn}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_shelf_item_route(
    shelf_id: UUID,
    isbn: str,
    current_user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_session),
):
    try:
        await remove_shelf_item(session, current_user_id, shelf_id, isbn)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
