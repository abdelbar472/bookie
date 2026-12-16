"""MongoDB access layer for the standalone catalogue service.

The app starts even when MongoDB is offline; database-backed routes return a
clear 503 through :func:`require_database`.
"""

from __future__ import annotations

import asyncio
import logging

from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from .config import settings

logger = logging.getLogger(__name__)

client = AsyncIOMotorClient(
    settings.MONGODB_URL,
    serverSelectionTimeoutMS=settings.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
)
database: AsyncIOMotorDatabase = client[settings.MONGODB_DB]

books_collection = database["books"]
authors_collection = database["authors"]
series_collection = database["series"]


async def ping_database() -> bool:
    """Return True when MongoDB answers a ping."""
    try:
        await client.admin.command("ping")
        return True
    except Exception as exc:
        logger.warning("MongoDB ping failed: %s", exc)
        return False


async def require_database() -> AsyncIOMotorDatabase:
    """FastAPI dependency: fail fast with 503 if MongoDB is unavailable."""
    if not await ping_database():
        raise HTTPException(
            status_code=503,
            detail=(
                "MongoDB is unavailable. Set MONGODB_URL to a running MongoDB "
                "instance (e.g. MongoDB Atlas) and retry."
            ),
        )
    return database


async def ensure_indexes() -> None:
    """Create indexes for Arabic-aware text search and stable upserts."""
    await asyncio.gather(
        books_collection.create_index("normalized_title", name="books_normalized_title"),
        books_collection.create_index("normalized_authors", name="books_normalized_authors"),
        books_collection.create_index("search_text", name="books_search_text"),
        books_collection.create_index("isbn13", name="books_isbn13"),
        books_collection.create_index("isbn10", name="books_isbn10"),
        books_collection.create_index("slug", name="books_slug", unique=True, sparse=True),
        books_collection.create_index(
            "series.normalized_name", name="books_series_normalized_name"
        ),
        authors_collection.create_index(
            "normalized_name", name="authors_normalized_name", unique=True
        ),
        authors_collection.create_index("search_text", name="authors_search_text"),
        series_collection.create_index(
            "normalized_name", name="series_normalized_name", unique=True
        ),
        series_collection.create_index("search_text", name="series_search_text"),
        series_collection.create_index("book_ids", name="series_book_ids"),
    )


def close_database() -> None:
    client.close()


__all__ = [
    "authors_collection",
    "books_collection",
    "client",
    "close_database",
    "database",
    "ensure_indexes",
    "ping_database",
    "require_database",
    "series_collection",
]
