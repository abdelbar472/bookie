"""Shared user-profile update logic for interaction events.

Both the Kafka consumer and the gRPC ``UpdateUserProfile`` RPC use this module,
so social actions and direct calls produce the same Qdrant user vectors.
"""

from __future__ import annotations

import logging
from typing import Any

from . import catalogue_client
from .config import settings
from .database import database
from .vector import get_qdrant_client, ping_qdrant, point_id, upsert_user_vector

logger = logging.getLogger(__name__)

_NEGATIVE_INTERACTIONS = {"dislike", "unlike", "hide", "remove", "ignore"}


async def resolve_book_id(book_ref: str) -> str:
    """Resolve an ISBN or catalogue id to the internal book id used by vectors."""
    value = str(book_ref or "").strip()
    if not value:
        return ""
    book = await catalogue_client.get_book_by_isbn(value)
    if not book:
        books = await catalogue_client.get_books_by_ids([value])
        book = books[0] if books else None
    if not book:
        return ""
    return str(book.get("_id") or book.get("id") or "")


async def update_user_from_interaction(
    *,
    user_id: str,
    book_id: str,
    interaction_type: str,
    value: float = 0.0,
    profile_text: str = "",
) -> dict[str, Any]:
    """Apply one interaction to a user's Qdrant profile vector.

    Returns a result dict. If Qdrant is unavailable, returns a dict with
    ``indexed=False`` so callers can degrade gracefully instead of crashing.
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")

    qdrant_ok = await ping_qdrant()
    if not qdrant_ok:
        logger.warning("Qdrant unavailable; skipping interaction for user %s", uid)
        return {
            "user_id": uid,
            "books_used": 0,
            "indexed": False,
            "resolved_book_id": "",
            "liked_book_ids": [],
            "qdrant_unavailable": True,
        }

    records = await get_qdrant_client().retrieve(
        collection_name=settings.QDRANT_USERS_COLLECTION,
        ids=[point_id("user", uid)],
        with_payload=True,
        with_vectors=False,
    )
    payload = dict(records[0].payload or {}) if records else {}
    liked = [
        str(item)
        for item in (payload.get("liked_book_ids") or [])
        if str(item).strip()
    ]

    resolved = await resolve_book_id(book_id)
    interaction = str(interaction_type or "").strip().lower()
    positive = (
        bool(resolved)
        and interaction not in _NEGATIVE_INTERACTIONS
        and float(value) >= 0
    )
    if positive and resolved not in liked:
        liked.append(resolved)
    elif interaction in _NEGATIVE_INTERACTIONS and resolved:
        liked = [item for item in liked if item != resolved]

    text = str(profile_text or "").strip() or str(payload.get("profile_text") or "").strip()
    if not liked and not text:
        text = (
            f"Interaction {interaction or 'unknown'} "
            f"on book {book_id or 'unknown'}"
        )

    result = await upsert_user_vector(database, uid, liked, text)
    return {**result, "resolved_book_id": resolved, "liked_book_ids": liked}


__all__ = ["resolve_book_id", "update_user_from_interaction"]
