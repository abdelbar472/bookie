"""Optional gateways to services that live outside this monolith.

Book metadata stays behind the ``BookService`` gRPC boundary. Social
interactions are now published to Kafka for asynchronous user-profile updates;
``core`` no longer calls ``RecommendationService.UpdateUserProfile``.

Set ``EXTERNAL_SERVICES_ENABLED=true`` (and provide the ``proto`` package) to
enable book lookups. Set ``KAFKA_ENABLED=true`` to publish interactions. With
both disabled the monolith runs completely standalone.
"""

import asyncio
import logging
from typing import Any
from uuid import UUID

import grpc

from . import events
from .config import settings

logger = logging.getLogger(__name__)

_channels: list[grpc.aio.Channel] = []
_book_client: tuple[Any, Any] | None = None


def _addr(host: str, port: int) -> str:
    if host in ("localhost", "0.0.0.0"):
        host = "127.0.0.1"
    return f"{host}:{port}"


def _get_book_client() -> tuple[Any, Any]:
    global _book_client
    if _book_client is None:
        from proto import book_v4_pb2, book_v4_pb2_grpc  # noqa: PLC0415

        channel = grpc.aio.insecure_channel(
            _addr(settings.BOOK_GRPC_HOST, settings.BOOK_GRPC_PORT)
        )
        _channels.append(channel)
        _book_client = (book_v4_pb2_grpc.BookServiceStub(channel), book_v4_pb2)
        logger.info(
            "Book gateway connected to %s",
            _addr(settings.BOOK_GRPC_HOST, settings.BOOK_GRPC_PORT),
        )
    return _book_client


async def _call(rpc: Any, description: str) -> Any | None:
    """Await an external RPC with a timeout; return None on failure."""
    try:
        return await asyncio.wait_for(rpc, timeout=settings.EXTERNAL_GRPC_TIMEOUT)
    except (grpc.aio.AioRpcError, asyncio.TimeoutError, OSError) as exc:
        logger.warning("%s failed: %s", description, exc)
        return None


async def assert_book_exists(book_ref: str) -> None:
    """Validate an ISBN, book id, or slug with the Book service.

    The remote boundary still uses the ``GetBook(isbn=...)`` message for
    compatibility, but the catalogue resolves ids and slugs too, which lets
    social interactions work for books without an ISBN.
    """
    if not settings.EXTERNAL_SERVICES_ENABLED:
        logger.debug("Book gateway disabled – accepting book ref %s", book_ref)
        return

    stub, pb2 = _get_book_client()
    response = await _call(stub.GetBook(pb2.GetBookRequest(isbn=book_ref)), "Book.GetBook")
    if response is None:
        raise ValueError(f"Could not verify book {book_ref} with Book service")
    if not response.HasField("book") or not response.book.isbn:
        raise ValueError(f"Book {book_ref} not found")


async def get_book_details(isbn: str) -> dict[str, Any]:
    """Return display metadata for a shelf item, or ``{}`` if unavailable."""
    if not settings.EXTERNAL_SERVICES_ENABLED:
        return {}

    stub, pb2 = _get_book_client()
    response = await _call(stub.GetBook(pb2.GetBookRequest(isbn=isbn)), "Book.GetBook")
    if response is None or not response.HasField("book"):
        return {}

    book = response.book

    def first(*names: str) -> Any:
        for name in names:
            value = getattr(book, name, None)
            if value not in (None, ""):
                return value
        return None

    return {
        "title": first("title"),
        "year": first("year", "published_year"),
        "author_id": first("author_id"),
        "author_name": first("author_name", "author"),
        "publisher": first("publisher"),
    }


async def track_interaction(
    *,
    user_id: UUID,
    book_id: str,
    interaction_type: str,
    value: float = 0.0,
) -> bool:
    """Queue a social interaction for discovery via Kafka (never blocks on it)."""
    if not settings.KAFKA_ENABLED:
        return False
    return await events.publish_interaction(
        user_id=user_id,
        book_id=book_id,
        interaction_type=interaction_type,
        value=value,
    )


async def close_external_channels() -> None:
    """Close lazily opened gRPC channels on shutdown."""
    global _book_client
    for channel in _channels:
        await channel.close()
    _channels.clear()
    _book_client = None
