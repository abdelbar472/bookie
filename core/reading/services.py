"""Business logic for reading progress, quotes, and editions."""

from datetime import datetime, timezone
from typing import Tuple
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import BookEdition, BookProgress, BookQuote, BookView
from .schemas import EditionCreateRequest, ProgressUpsertRequest, QuoteCreateRequest


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_tz(value):
    """Make a naive datetime timezone-aware (UTC); pass None through."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


# ---------------------------------------------------------------------------
# Progress
# ---------------------------------------------------------------------------

async def upsert_progress(
    session: AsyncSession,
    user_id: UUID,
    isbn: str,
    payload: ProgressUpsertRequest,
) -> BookProgress:
    row = (
        await session.execute(
            select(BookProgress).where(BookProgress.user_id == user_id, BookProgress.isbn == isbn)
        )
    ).scalar_one_or_none()

    now = utc_now()
    if row:
        row.current_page = payload.current_page
        row.total_pages = payload.total_pages
        row.percent = payload.percent
        row.status = payload.status
        row.read_count = payload.read_count
        row.started_at = _ensure_tz(payload.started_at)
        row.finished_at = _ensure_tz(payload.finished_at)
        row.last_updated = now
    else:
        row = BookProgress(
            user_id=user_id,
            isbn=isbn,
            current_page=payload.current_page,
            total_pages=payload.total_pages,
            percent=payload.percent,
            status=payload.status,
            started_at=_ensure_tz(payload.started_at),
            finished_at=_ensure_tz(payload.finished_at),
            read_count=payload.read_count,
            last_updated=now,
        )
        session.add(row)

    await session.commit()
    await session.refresh(row)
    return row


async def get_progress(
    session: AsyncSession, user_id: UUID, isbn: str
) -> BookProgress | None:
    return (
        await session.execute(
            select(BookProgress).where(BookProgress.user_id == user_id, BookProgress.isbn == isbn)
        )
    ).scalar_one_or_none()


async def list_user_progress(
    session: AsyncSession,
    user_id: UUID,
    skip: int = 0,
    limit: int = 20,
) -> Tuple[list[BookProgress], int]:
    total = (
        await session.execute(
            select(func.count()).select_from(BookProgress).where(BookProgress.user_id == user_id)
        )
    ).scalar_one()
    rows = (
        await session.execute(
            select(BookProgress)
            .where(BookProgress.user_id == user_id)
            .order_by(BookProgress.last_updated.desc())
            .offset(skip)
            .limit(limit)
        )
    ).scalars().all()
    return list(rows), int(total)


# ---------------------------------------------------------------------------
# Quotes
# ---------------------------------------------------------------------------

async def create_quote(
    session: AsyncSession, user_id: UUID, payload: QuoteCreateRequest
) -> BookQuote:
    row = BookQuote(
        user_id=user_id,
        isbn=payload.isbn,
        content=payload.content,
        page=payload.page,
        location=payload.location,
        note=payload.note,
        is_public=payload.is_public,
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return row


async def get_quote(session: AsyncSession, quote_id: UUID, user_id: UUID) -> BookQuote | None:
    return (
        await session.execute(
            select(BookQuote).where(BookQuote.id == quote_id, BookQuote.user_id == user_id)
        )
    ).scalar_one_or_none()


async def list_user_quotes(
    session: AsyncSession,
    user_id: UUID,
    skip: int = 0,
    limit: int = 20,
) -> Tuple[list[BookQuote], int]:
    total = (
        await session.execute(select(func.count()).select_from(BookQuote).where(BookQuote.user_id == user_id))
    ).scalar_one()
    rows = (
        await session.execute(
            select(BookQuote)
            .where(BookQuote.user_id == user_id)
            .order_by(BookQuote.shared_at.desc())
            .offset(skip)
            .limit(limit)
        )
    ).scalars().all()
    return list(rows), int(total)


async def list_book_quotes(
    session: AsyncSession,
    isbn: str,
    skip: int = 0,
    limit: int = 20,
) -> Tuple[list[BookQuote], int]:
    total = (
        await session.execute(
            select(func.count()).select_from(BookQuote).where(
                BookQuote.isbn == isbn, BookQuote.is_public.is_(True)
            )
        )
    ).scalar_one()
    rows = (
        await session.execute(
            select(BookQuote)
            .where(BookQuote.isbn == isbn, BookQuote.is_public.is_(True))
            .order_by(BookQuote.shared_at.desc())
            .offset(skip)
            .limit(limit)
        )
    ).scalars().all()
    return list(rows), int(total)


async def delete_quote(session: AsyncSession, quote_id: UUID, user_id: UUID) -> bool:
    row = await get_quote(session, quote_id, user_id)
    if not row:
        return False
    await session.delete(row)
    await session.commit()
    return True


# ---------------------------------------------------------------------------
# Editions
# ---------------------------------------------------------------------------

async def create_edition(
    session: AsyncSession, payload: EditionCreateRequest
) -> BookEdition:
    existing = (
        await session.execute(
            select(BookEdition).where(
                BookEdition.isbn == payload.isbn, BookEdition.format == payload.format
            )
        )
    ).scalar_one_or_none()
    if existing:
        from sqlalchemy.exc import IntegrityError

        raise ValueError(f"Edition already exists for {payload.isbn} ({payload.format})")

    row = BookEdition(
        isbn=payload.isbn,
        format=payload.format,
        publisher=payload.publisher,
        narrator=payload.narrator,
        publication_date=payload.publication_date,
        cover_url=payload.cover_url,
        is_primary=payload.is_primary,
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return row


async def get_editions_for_book(
    session: AsyncSession, isbn: str
) -> list[BookEdition]:
    rows = (
        await session.execute(
            select(BookEdition)
            .where(BookEdition.isbn == isbn)
            .order_by(BookEdition.is_primary.desc(), BookEdition.id.asc())
        )
    ).scalars().all()
    return list(rows)


async def get_user_editions(
    session: AsyncSession,
    user_id: UUID,
    skip: int = 0,
    limit: int = 20,
) -> Tuple[list[BookEdition], int]:
    # Editions are shared/catalogue-level, not user-owned. List all with pagination.
    total = (
        await session.execute(select(func.count()).select_from(BookEdition))
    ).scalar_one()
    rows = (
        await session.execute(
            select(BookEdition)
            .order_by(BookEdition.isbn.asc(), BookEdition.format.asc())
            .offset(skip)
            .limit(limit)
        )
    ).scalars().all()
    return list(rows), int(total)


# ---------------------------------------------------------------------------
# Book views (recommendation signal)
# ---------------------------------------------------------------------------

async def record_view(
    session: AsyncSession, user_id: UUID, isbn: str
) -> BookView:
    """Record that a user viewed a book detail page."""
    row = (
        await session.execute(
            select(BookView).where(BookView.user_id == user_id, BookView.isbn == isbn)
        )
    ).scalar_one_or_none()
    if row:
        row.viewed_at = utc_now()
    else:
        row = BookView(user_id=user_id, isbn=isbn)
        session.add(row)
    await session.commit()
    await session.refresh(row)
    return row


async def get_user_viewed_isbns(
    session: AsyncSession, user_id: UUID, limit: int = 100
) -> list[str]:
    """ISBNs a user has viewed, most recent first."""
    rows = (
        await session.execute(
            select(BookView.isbn)
            .where(BookView.user_id == user_id)
            .order_by(BookView.viewed_at.desc())
            .limit(limit)
        )
    ).scalars().all()
    return list(rows)


# ---------------------------------------------------------------------------
# Recommendations (Spotify/Pinterest-style collaborative filtering)
# ---------------------------------------------------------------------------

async def get_recommendations_for_user(
    session: AsyncSession,
    user_id: UUID,
    limit: int = 20,
) -> list[tuple[str, int, str]]:
    """
    Return recommended ISBNs for a user.

    Algorithm (hybrid collaborative + content-based):
    1. Find ISBNs the user has viewed.
    2. Find other users who viewed those same ISBNs.
    3. Find ISBNs those other users viewed (but the current user hasn't).
    4. Score by how many co-viewers each candidate has.
    5. Return top ISBNs with score and reason.

    Returns list of (isbn, score, reason).
    """
    user_isbns = await get_user_viewed_isbns(session, user_id, limit=100)
    if not user_isbns:
        return []

    user_isbn_set = set(user_isbns)

    # 1. Find other users who viewed any of the current user's books (co-viewers).
    co_viewer_ids = (
        await session.execute(
            select(BookView.user_id)
            .where(BookView.isbn.in_(user_isbn_set))
            .where(BookView.user_id != user_id)
            .distinct()
        )
    ).scalars().all()
    if not co_viewer_ids:
        return []

    # 2. Find ALL books those co-viewers viewed (not just the shared ones).
    co_viewed_rows = (
        await session.execute(
            select(BookView.user_id, BookView.isbn).where(BookView.user_id.in_(co_viewer_ids))
        )
    ).all()

    # 3. Candidates = books co-viewers viewed that the current user hasn't.
    candidate_scores: dict[str, int] = {}
    candidate_reasons: dict[str, str] = {}
    for _viewer_id, isbn in co_viewed_rows:
        if isbn in user_isbn_set:
            continue
        candidate_scores[isbn] = candidate_scores.get(isbn, 0) + 1
        candidate_reasons.setdefault(isbn, "Readers like you also read this")

    ranked = sorted(candidate_scores.items(), key=lambda x: x[1], reverse=True)
    return [(isbn, score, candidate_reasons.get(isbn, "Recommended for you")) for isbn, score in ranked[:limit]]


async def get_popular_isbns(
    session: AsyncSession,
    limit: int = 20,
    exclude: set[str] | None = None,
) -> list[tuple[str, int, str]]:
    """Most-viewed ISBNs overall (fallback when no user history)."""
    exclude = exclude or set()
    rows = (
        await session.execute(
            select(BookView.isbn, func.count(BookView.id))
            .group_by(BookView.isbn)
            .order_by(func.count(BookView.id).desc())
            .limit(limit * 3)
        )
    ).all()
    results = []
    for isbn, count in rows:
        if isbn in exclude:
            continue
        results.append((isbn, count, "Popular right now"))
        if len(results) >= limit:
            break
    return results
