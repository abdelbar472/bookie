"""gRPC RecommendationService server for the standalone discovery service.

Implements the recommendation boundary used by ``core`` and also exposes
recommendations and RAG over gRPC for other services.
"""

from __future__ import annotations

import logging
import sys
from concurrent import futures
from pathlib import Path
from typing import Any

import grpc
from fastapi import HTTPException

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from proto import recommendation_pb2, recommendation_pb2_grpc  # noqa: E402

from . import events  # noqa: E402
from .config import settings  # noqa: E402
from .interactions import update_user_from_interaction  # noqa: E402
from .vector import answer_rag, ping_qdrant, recommend_books  # noqa: E402

logger = logging.getLogger(__name__)

_server: grpc.aio.Server | None = None


class RecommendationService(recommendation_pb2_grpc.RecommendationServiceServicer):
    """User-profile, recommendation and RAG RPCs backed by Qdrant."""

    async def UpdateUserProfile(self, request: Any, context: Any) -> Any:
        event = request.event
        user_id = str(event.user_id or "").strip()
        if not user_id:
            return recommendation_pb2.UpdateUserProfileResponse(success=False)

        try:
            await update_user_from_interaction(
                user_id=user_id,
                book_id=str(event.book_id or ""),
                interaction_type=str(event.interaction_type or ""),
                value=float(event.value),
                profile_text=str(request.profile_text or ""),
            )
            return recommendation_pb2.UpdateUserProfileResponse(success=True)
        except Exception as exc:
            logger.warning("gRPC UpdateUserProfile failed for %s: %s", user_id, exc)
            return recommendation_pb2.UpdateUserProfileResponse(success=False)

    async def Recommend(self, request: Any, context: Any) -> Any:
        try:
            hits = await recommend_books(request.user_id, request.limit or 5)
        except HTTPException as exc:
            code = (
                grpc.StatusCode.NOT_FOUND
                if exc.status_code == 404
                else grpc.StatusCode.INVALID_ARGUMENT
            )
            await context.abort(code, str(exc.detail))
        except Exception as exc:
            logger.warning("gRPC Recommend failed: %s", exc)
            await context.abort(grpc.StatusCode.INTERNAL, str(exc))

        return recommendation_pb2.RecommendResponse(
            hits=[
                recommendation_pb2.Hit(
                    book_id=str(hit.get("book_id") or ""),
                    score=float(hit.get("score") or 0.0),
                    title=str(hit.get("title") or ""),
                    authors=[str(author) for author in (hit.get("authors") or [])],
                    language=str(hit.get("language") or ""),
                )
                for hit in hits
            ]
        )

    async def AskRag(self, request: Any, context: Any) -> Any:
        try:
            result = await answer_rag(request.question, request.limit or 5)
        except HTTPException as exc:
            await context.abort(grpc.StatusCode.INVALID_ARGUMENT, str(exc.detail))
        except Exception as exc:
            logger.warning("gRPC AskRag failed: %s", exc)
            await context.abort(grpc.StatusCode.INTERNAL, str(exc))

        return recommendation_pb2.AskRagResponse(
            answer=str(result.get("answer") or ""),
            mode=str(result.get("mode") or ""),
        )

    async def Health(self, request: Any, context: Any) -> Any:
        qdrant_ok = await ping_qdrant()
        return recommendation_pb2.HealthResponse(
            ok=True,
            qdrant=qdrant_ok,
            kafka=events.is_running(),
        )


def is_running() -> bool:
    return _server is not None


async def start_server() -> None:
    """Start the gRPC server; log and continue if the port is unavailable."""
    global _server
    if not settings.GRPC_ENABLED:
        logger.info("gRPC RecommendationService disabled by GRPC_ENABLED=false")
        return
    try:
        server = grpc.aio.server(
            futures.ThreadPoolExecutor(max_workers=settings.GRPC_MAX_WORKERS)
        )
        recommendation_pb2_grpc.add_RecommendationServiceServicer_to_server(
            RecommendationService(), server
        )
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
            "gRPC RecommendationService listening on %s:%s",
            settings.GRPC_HOST,
            bound_port,
        )
    except Exception as exc:
        _server = None
        logger.warning("gRPC RecommendationService unavailable; HTTP still works: %s", exc)


async def stop_server() -> None:
    global _server
    server, _server = _server, None
    if server is not None:
        await server.stop(2.0)


__all__ = ["RecommendationService", "is_running", "start_server", "stop_server"]
