"""MongoDB access for discovery.

Discovery only reads the catalogue's ``books`` collection to build vectors; it
does not write catalogue records. The app starts even when MongoDB is offline
and database-backed routes return a clear 503 through :func:`require_database`.
"""

from __future__ import annotations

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


async def ping_database() -> bool:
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
            detail="MongoDB is unavailable; reindex needs the catalogue books collection.",
        )
    return database


def close_database() -> None:
    client.close()


__all__ = [
    "books_collection",
    "client",
    "close_database",
    "database",
    "ping_database",
    "require_database",
]
