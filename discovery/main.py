"""Standalone FastAPI discovery service.

Run from the workspace root::

    python -m uvicorn discovery.main:app --reload --port 8002

Or from inside ``discovery\\``::

    python -m uvicorn main:app --reload --port 8002
    python run.py --reload --port 8002

It embeds catalogue books/users in Qdrant and provides semantic search,
recommendations and RAG. It does not import anything from ``core`` or
``catalogue``.
"""

from __future__ import annotations

import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

# Support both launch styles (root package and direct directory launch).
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from discovery.catalogue_client import start_client as start_book_client, stop_client as stop_book_client  # noqa: E402
from discovery.config import settings  # noqa: E402
from discovery.database import close_database, ping_database  # noqa: E402
from discovery.events import is_running as kafka_running, start_consumer, stop_consumer  # noqa: E402
from discovery.grpc_server import is_running as grpc_running, start_server, stop_server  # noqa: E402
from discovery.routers import router as discovery_router  # noqa: E402
from discovery.schemas import HealthResponse  # noqa: E402
from discovery.metrics import MetricsMiddleware, metrics_endpoint  # noqa: E402
from discovery.vector import close_qdrant, ensure_collections, ping_qdrant  # noqa: E402

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("discovery.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting standalone discovery service…")
    if await ping_database():
        logger.info("MongoDB ready: %s", settings.MONGODB_DB)
    else:
        logger.warning(
            "MongoDB is unavailable at %s – reindex routes will return 503",
            settings.MONGODB_URL,
        )

    if await ping_qdrant():
        try:
            await ensure_collections()
            logger.info(
                "Qdrant ready: %s / %s",
                settings.QDRANT_BOOKS_COLLECTION,
                settings.QDRANT_USERS_COLLECTION,
            )
        except Exception as exc:
            logger.warning("Could not create Qdrant collections: %s", exc)
    else:
        logger.warning(
            "Qdrant is unavailable at %s – vector routes will return 503",
            settings.QDRANT_URL,
        )
    await start_book_client()
    await start_consumer()
    await start_server()
    yield
    await stop_server()
    await stop_consumer()
    await stop_book_client()
    await close_qdrant()
    close_database()
    logger.info("Discovery service stopped")


app = FastAPI(
    title="Bookiev2 Discovery API",
    description=(
        "Qdrant-backed book/user embeddings with Arabic-aware semantic search, "
        "recommendations and retrieval-augmented answers. Books are read from "
        "the catalogue MongoDB collection."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(MetricsMiddleware)

app.include_router(discovery_router)


@app.get("/", include_in_schema=False)
async def root() -> dict[str, str]:
    return {"docs": "/docs", "health": "/health", "api": "/api/v1/discovery"}


@app.get("/health", response_model=HealthResponse)
@app.get("/api/v1/health", response_model=HealthResponse)
async def health() -> dict[str, object]:
    mongo_ok = await ping_database()
    qdrant_ok = await ping_qdrant()
    return {
        "status": "healthy" if mongo_ok and qdrant_ok else "degraded",
        "service": "bookiev2-discovery",
        "mongodb": mongo_ok,
        "qdrant": qdrant_ok,
        "kafka": kafka_running(),
        "grpc": grpc_running(),
        "model": settings.EMBEDDING_MODEL,
        "dimensions": settings.EMBEDDING_DIM,
    }


@app.get("/metrics", include_in_schema=False)
async def metrics() -> Response:
    return metrics_endpoint()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "discovery.main:app",
        host=settings.HTTP_HOST,
        port=settings.HTTP_PORT,
        reload=False,
    )
