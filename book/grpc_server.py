"""gRPC server for Book Service V4."""

import asyncio
import logging
from concurrent import futures
from typing import Optional

import grpc

# Use V4
from proto import book_v4_pb2, book_v4_pb2_grpc
from database import db

logger = logging.getLogger(__name__)


class BookService(book_v4_pb2_grpc.BookServiceServicer):

    async def GetBook(self, request, context):
        """Get book by ISBN - with Auto Enrichment"""
        isbn = request.isbn.strip() if request.isbn else ""
        logger.info(f"gRPC GetBook called with ISBN: {isbn}")

        try:
            if not isbn:
                context.set_code(grpc.StatusCode.INVALID_ARGUMENT)
                context.set_details("ISBN is required")
                return book_v4_pb2.GetBookResponse()

            book_data = await db.get_book_by_isbn(isbn)

            if not book_data:
                logger.info(f"Book {isbn} not found → Starting auto-enrichment")

                # Auto trigger enrichment
                from services.enrichment import enrichment_service
                # Run enrichment in background
                asyncio.create_task(enrichment_service.enrich_by_isbn(isbn))

                context.set_code(grpc.StatusCode.NOT_FOUND)
                context.set_details(f"Book with ISBN {isbn} not found. Enrichment started. Try again in a few seconds.")
                return book_v4_pb2.GetBookResponse()

            # Book found → return it
            return book_v4_pb2.GetBookResponse(
                book=book_v4_pb2.BookPayload(
                    isbn=str(book_data.get("isbn_13") or book_data.get("isbn") or book_data.get("isbn_10") or isbn),
                    work_id=str(book_data.get("work_id") or book_data.get("_id") or ""),
                    title=str(book_data.get("title", "")),
                    primary_author=str(book_data.get("primary_author", "")),
                    authors=book_data.get("authors", []) or [],
                    year=int(book_data.get("first_published_year") or book_data.get("year") or 0),
                    description=str(book_data.get("description", "")),
                )
            )

        except Exception as exc:
            logger.error(f"Error in GetBook (ISBN {isbn}): {exc}", exc_info=True)
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Internal server error")
            return book_v4_pb2.GetBookResponse()
    async def GetBookByWorkId(self, request, context):
        """Keep backward compatibility."""
        work_id = request.work_id
        try:
            book_data = await db.get_book(work_id)
            if not book_data:
                context.set_code(grpc.StatusCode.NOT_FOUND)
                context.set_details("Book not found")
                return book_v4_pb2.GetBookResponse()

            return book_v4_pb2.GetBookResponse(
                book=book_v4_pb2.BookPayload(
                    isbn=book_data.get("isbn", ""),
                    work_id=book_data.get("work_id", ""),
                    title=book_data.get("title", ""),
                    primary_author=book_data.get("primary_author", ""),
                    authors=book_data.get("authors", []),
                    year=book_data.get("year", 0),
                    description=book_data.get("description", ""),
                )
            )
        except Exception as exc:
            logger.error(f"Error in GetBookByWorkId: {exc}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details("Internal error")
            return book_v4_pb2.GetBookResponse()


async def start_grpc_server(host: str = "0.0.0.0", port: int = 50057):
    """Start the V4 gRPC server."""
    server = grpc.aio.server(futures.ThreadPoolExecutor(max_workers=10))

    # Register V4 service
    book_v4_pb2_grpc.add_BookServiceServicer_to_server(BookService(), server)

    server.add_insecure_port(f"{host}:{port}")
    await server.start()

    logger.info(f"✅ Book V4 gRPC server started on {host}:{port}")
    return server