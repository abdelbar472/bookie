"""Standalone FastAPI catalogue service.

Run from the workspace root::

    python -m uvicorn catalogue.main:app --reload --port 8001

It does not import anything from ``core``.
"""

from __future__ import annotations

import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

# Support both launch styles:
#   from workspace root:  uvicorn catalogue.main:app
#   from catalogue dir:   uvicorn main:app  /  python run.py
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from catalogue.config import settings  # noqa: E402
from catalogue.database import close_database, ensure_indexes, ping_database  # noqa: E402
from catalogue.events import is_enabled as kafka_enabled, start_events, stop_events  # noqa: E402
from catalogue.external import close_http_client  # noqa: E402
from catalogue.grpc_server import is_running as grpc_running, start_server, stop_server  # noqa: E402
from catalogue.routers import router as catalogue_router  # noqa: E402
from catalogue.schemas import HealthResponse  # noqa: E402
from catalogue.metrics import MetricsMiddleware, metrics_endpoint  # noqa: E402

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("catalogue.main")

SOURCES = ("google_books", "openlibrary", "internet_archive", "wikipedia")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting standalone catalogue service…")
    if await ping_database():
        try:
            await ensure_indexes()
            logger.info("MongoDB ready: %s", settings.MONGODB_DB)
        except Exception as exc:
            logger.warning("Could not create MongoDB indexes: %s", exc)
    else:
        logger.warning(
            "MongoDB is unavailable at %s – database routes will return 503",
            settings.MONGODB_URL,
        )
    await start_events()
    await start_server()
    yield
    await stop_server()
    await stop_events()
    await close_http_client()
    close_database()
    logger.info("Catalogue service stopped")


app = FastAPI(
    title="Bookiev2 Catalogue API",
    description=(
        "Standalone book/author/series catalogue with Arabic-aware search. "
        "Data comes from Google Books, OpenLibrary, Internet Archive and "
        "Wikipedia and is stored in MongoDB."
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

app.include_router(catalogue_router)


@app.get("/", include_in_schema=False)
async def root() -> dict[str, str]:
    return {"docs": "/docs", "health": "/health", "api": "/api/v1/catalogue"}


@app.get("/health", response_model=HealthResponse)
@app.get("/api/v1/health", response_model=HealthResponse)
async def health() -> dict[str, object]:
    mongo_ok = await ping_database()
    return {
        "status": "healthy" if mongo_ok else "degraded",
        "service": "bookiev2-catalogue",
        "mongodb": mongo_ok,
        "kafka": kafka_enabled(),
        "grpc": grpc_running(),
        "sources": list(SOURCES),
        "google_books_configured": bool(settings.GOOGLE_BOOKS_API_KEY),
    }


@app.get("/metrics", include_in_schema=False)
async def metrics() -> Response:
    return metrics_endpoint()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "catalogue.main:app",
        host=settings.HTTP_HOST,
        port=settings.HTTP_PORT,
        reload=False,
    )
