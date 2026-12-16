"""gRPC BookService server for the standalone catalogue service.

Exposes the book lookup boundary that ``core`` and ``discovery`` already
expect. The server is optional: when it cannot bind (for example during a
reload), the HTTP API keeps working.
"""

from __future__ import annotations

import logging
import sys
from concurrent import futures
from pathlib import Path
from typing import Any

import grpc

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from proto import book_v4_pb2, book_v4_pb2_grpc  # noqa: E402

from . import services  # noqa: E402
from .config import settings  # noqa: E402
from .database import database, ping_database  # noqa: E402

logger = logging.getLogger(__name__)

_server: grpc.aio.Server | None = None


def _text(value: Any) -> str:
    return "" if value is None else str(value)


def _series_name(book: dict[str, Any]) -> str:
    series = book.get("series")
    if isinstance(series, dict):
        return _text(series.get("name"))
    if isinstance(series, str):
        return series
    return ""


def _to_proto(book: dict[str, Any], requested_isbn: str = "") -> Any:
    authors = [_text(author) for author in (book.get("authors") or []) if author]
    subjects = [_text(subject) for subject in (book.get("subjects") or []) if subject]
    isbn = (
        _text(book.get("isbn13"))
        or _text(book.get("isbn10"))
        or _text(requested_isbn)
    )
    year = _text(book.get("published_year") or book.get("year"))
    return book_v4_pb2.Book(
        id=_text(book.get("id") or book.get("_id")),
        isbn=isbn,
        title=_text(book.get("title")),
        year=year,
        published_year=year,
        author_id=_text(book.get("author_id")),
        author_name=_text(book.get("author_name") or (authors[0] if authors else "")),
        publisher=_text(book.get("publisher")),
        description=_text(book.get("description")),
        language=_text(book.get("language")),
        series_name=_series_name(book),
        cover_url=_text(book.get("cover_url")),
        authors=authors,
        subjects=subjects,
    )


class BookService(book_v4_pb2_grpc.BookServiceServicer):
    """Read-only catalogue lookups used by the other services."""

    async def GetBook(self, request: Any, context: Any) -> Any:
        try:
            # Accept ISBN, stable book id, or SEO slug so social writes work
            # for titles without an ISBN as well.
            book = await services.get_book(database, request.isbn)
        except Exception as exc:
            logger.warning("gRPC GetBook failed: %s", exc)
            await context.abort(grpc.StatusCode.UNAVAILABLE, "MongoDB unavailable")
        if not book:
            return book_v4_pb2.GetBookResponse(found=False)
        return book_v4_pb2.GetBookResponse(
            found=True,
            book=_to_proto(book, request.isbn),
        )

    async def GetBooksByIds(self, request: Any, context: Any) -> Any:
        try:
            books = await services.get_books_by_ids(database, list(request.ids))
        except Exception as exc:
            logger.warning("gRPC GetBooksByIds failed: %s", exc)
            await context.abort(grpc.StatusCode.UNAVAILABLE, "MongoDB unavailable")
        return book_v4_pb2.BooksResponse(
            books=[_to_proto(book) for book in books]
        )

    async def GetBooksByAuthor(self, request: Any, context: Any) -> Any:
        try:
            books = await services.get_books_by_author(database, request.name)
        except Exception as exc:
            logger.warning("gRPC GetBooksByAuthor failed: %s", exc)
            await context.abort(grpc.StatusCode.UNAVAILABLE, "MongoDB unavailable")
        return book_v4_pb2.BooksResponse(
            books=[_to_proto(book) for book in books]
        )

    async def Health(self, request: Any, context: Any) -> Any:
        mongo_ok = await ping_database()
        return book_v4_pb2.HealthResponse(
            ok=True,
            service="catalogue",
            mongodb=mongo_ok,
        )


def is_running() -> bool:
    return _server is not None


async def start_server() -> None:
    """Start the gRPC server; log and continue if the port is unavailable."""
    global _server
    if not settings.GRPC_ENABLED:
        logger.info("gRPC BookService disabled by GRPC_ENABLED=false")
        return
    try:
        server = grpc.aio.server(
            futures.ThreadPoolExecutor(max_workers=settings.GRPC_MAX_WORKERS)
        )
        book_v4_pb2_grpc.add_BookServiceServicer_to_server(BookService(), server)
        bound_port = server.add_insecure_port(
            f"{settings.GRPC_HOST}:{settings.GRPC_PORT}"
        )
        if bound_port == 0:
            raise RuntimeError(
                f"could not bind {settings.GRPC_HOST}:{settings.GRPC_PORT}"
            )
        await server.start()
        _server = server
        logger.info(
            "gRPC BookService listening on %s:%s",
            settings.GRPC_HOST,
            bound_port,
        )
    except Exception as exc:
        _server = None
        logger.warning("gRPC BookService unavailable; HTTP API still works: %s", exc)


async def stop_server() -> None:
    global _server
    server, _server = _server, None
    if server is not None:
        await server.stop(2.0)


__all__ = ["BookService", "is_running", "start_server", "stop_server"]
