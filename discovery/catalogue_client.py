"""gRPC client from discovery to catalogue's BookService.

Used by the Kafka event consumer so re-indexing fetches fresh book records over
the service boundary first and only falls back to direct MongoDB reads when
gRPC is unavailable. Discovery still does not import the ``catalogue`` package.
"""

from __future__ import annotations

import asyncio
import logging
import sys
from pathlib import Path
from typing import Any

import grpc

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from proto import book_v4_pb2, book_v4_pb2_grpc  # noqa: E402

from .config import settings  # noqa: E402

logger = logging.getLogger(__name__)

_channel: grpc.aio.Channel | None = None
_stub: Any | None = None
_retry_after: float = 0.0


def address() -> str:
    host = settings.CATALOGUE_GRPC_HOST
    if host in ("localhost", "0.0.0.0"):
        host = "127.0.0.1"
    return f"{host}:{settings.CATALOGUE_GRPC_PORT}"


def is_connected() -> bool:
    return _stub is not None and _channel is not None


def status() -> dict[str, Any]:
    return {
        "enabled": settings.GRPC_ENABLED,
        "address": address(),
        "connected": is_connected(),
        "timeout": settings.CATALOGUE_GRPC_TIMEOUT,
    }


async def start_client() -> None:
    """Open the channel; keep discovery usable if catalogue is not up yet."""
    global _channel, _stub, _retry_after
    if not settings.GRPC_ENABLED:
        logger.info("BookService gRPC client disabled by GRPC_ENABLED=false")
        return
    channel = grpc.aio.insecure_channel(address())
    try:
        await asyncio.wait_for(channel.channel_ready(), timeout=1.5)
        _channel = channel
        _stub = book_v4_pb2_grpc.BookServiceStub(channel)
        _retry_after = 0.0
        logger.info("BookService gRPC client connected to %s", address())
    except Exception as exc:
        await channel.close()
        _channel = None
        _stub = None
        logger.warning(
            "BookService gRPC client could not connect to %s; "
            "Kafka indexing will use MongoDB fallback: %s",
            address(),
            exc,
        )


async def stop_client() -> None:
    global _channel, _stub, _retry_after
    channel, _channel, _stub = _channel, None, None
    _retry_after = 0.0
    if channel is not None:
        await channel.close()


async def _ensure_stub() -> Any | None:
    """Retry a failed connection at most once every two seconds."""
    global _retry_after
    if _stub is not None or not settings.GRPC_ENABLED:
        return _stub
    now = asyncio.get_running_loop().time()
    if now < _retry_after:
        return None
    _retry_after = now + 2.0
    await start_client()
    return _stub


def _book_to_doc(book: Any) -> dict[str, Any]:
    """Map a protobuf Book back to the shape used by the embedding code."""
    authors = list(book.authors) or ([book.author_name] if book.author_name else [])
    return {
        "_id": book.id,
        "id": book.id,
        "title": book.title,
        "authors": authors,
        "description": book.description,
        "language": book.language,
        "series": {"name": book.series_name} if book.series_name else {},
        "cover_url": book.cover_url,
        "subjects": list(book.subjects),
        "published_year": book.published_year or book.year,
        "isbn13": book.isbn,
        "author_id": book.author_id,
        "publisher": book.publisher,
    }


async def get_books_by_ids(book_ids: list[str]) -> list[dict[str, Any]]:
    """Fetch books by stable id. Returns [] when gRPC is unavailable."""
    stub = await _ensure_stub()
    if not stub or not book_ids:
        return []
    try:
        response = await stub.GetBooksByIds(
            book_v4_pb2.GetBooksByIdsRequest(ids=[str(value) for value in book_ids]),
            timeout=settings.CATALOGUE_GRPC_TIMEOUT,
        )
        return [_book_to_doc(book) for book in response.books]
    except Exception as exc:
        logger.warning("BookService.GetBooksByIds failed: %s", exc)
        return []


async def get_books_by_author(name: str) -> list[dict[str, Any]]:
    """Fetch books by author name. Returns [] when gRPC is unavailable."""
    stub = await _ensure_stub()
    if not stub or not name:
        return []
    try:
        response = await stub.GetBooksByAuthor(
            book_v4_pb2.GetBooksByAuthorRequest(name=str(name)),
            timeout=settings.CATALOGUE_GRPC_TIMEOUT,
        )
        return [_book_to_doc(book) for book in response.books]
    except Exception as exc:
        logger.warning("BookService.GetBooksByAuthor failed: %s", exc)
        return []


async def get_book_by_isbn(isbn: str) -> dict[str, Any] | None:
    stub = await _ensure_stub()
    if not stub or not isbn:
        return None
    try:
        response = await stub.GetBook(
            book_v4_pb2.GetBookRequest(isbn=str(isbn)),
            timeout=settings.CATALOGUE_GRPC_TIMEOUT,
        )
        if not response.found or not response.HasField("book"):
            return None
        return _book_to_doc(response.book)
    except Exception as exc:
        logger.warning("BookService.GetBook failed: %s", exc)
        return None


__all__ = [
    "address",
    "get_book_by_isbn",
    "get_books_by_author",
    "get_books_by_ids",
    "is_connected",
    "start_client",
    "status",
    "stop_client",
]
