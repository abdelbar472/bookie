"""Single entry point for the Bookiev2 modular monolith.

Run with::

    uvicorn core.main:app --reload --port 8000
"""

import logging
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

# Make the shared ``proto`` package importable when core is launched by path.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from .config import settings
from .database import AsyncSessionLocal, create_db_and_tables
from .events import is_enabled as kafka_events_enabled
from .events import published_count, start_events, stop_events, topic_name
from .integrations import close_external_channels
from .metrics import MetricsMiddleware, metrics_endpoint  # noqa: E402

# Module HTTP adapters – all mounted in this one application.
from .auth.routers import router as auth_router  # noqa: E402
from .follow.routers import router as follow_router  # noqa: E402
from .reading.routers import router as reading_router  # noqa: E402
from .social.routers import router as social_router  # noqa: E402
from .user.routers import router as user_router  # noqa: E402

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

MODULES = ("auth", "user", "follow", "reading", "social")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("🚀 Monolith startup – creating tables for all modules…")
    await create_db_and_tables()
    logger.info("✅ Database ready (auth / user / follow / social tables)")
    # Backfill junction rows for pre-existing shelves (owner -> user_shelves).
    try:
        from .social.services import backfill_user_shelf_links

        async with AsyncSessionLocal() as session:
            created = await backfill_user_shelf_links(session)
        if created:
            logger.info("Backfilled %s user_shelves owner links", created)
    except Exception:
        logger.exception("Could not backfill user_shelves links")
    await start_events()
    yield
    logger.info("🛑 Closing external gateways…")
    await stop_events()
    await close_external_channels()
    logger.info("🛑 Monolith shutdown complete")


app = FastAPI(
    title="Bookiev2 API",
    description="Modular monolith: auth, user, follow and social modules in one process.",
    version="1.0.0",
    lifespan=lifespan,
)

# Serve uploaded files (avatars, etc.) from the persistent core data volume.
UPLOADS_DIR = Path(__file__).resolve().parent / "data" / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/api/v1/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(MetricsMiddleware)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.perf_counter()
    logger.info(">> %s %s", request.method, request.url.path)
    response = await call_next(request)
    logger.info(
        "<< %s %s – %s (%.3fs)",
        request.method,
        request.url.path,
        response.status_code,
        time.perf_counter() - start,
    )
    return response


@app.get("/health")
@app.get("/api/v1/health")
async def health() -> dict:
    return {
        "status": "healthy",
        "service": "bookiev2-monolith",
        "modules": list(MODULES),
        "external_gateways": settings.EXTERNAL_SERVICES_ENABLED,
        "kafka_events": kafka_events_enabled(),
        "interaction_topic": topic_name(),
        "interactions_published": published_count(),
    }

@app.get("/metrics", include_in_schema=False)
async def metrics() -> Response:
    return metrics_endpoint()


# Public HTTP contract is unchanged: auth/user stay at /api/v1,
# follow and social keep their /api/v1/follow and /api/v1/social prefixes.
app.include_router(auth_router, prefix="/api/v1")
app.include_router(user_router, prefix="/api/v1")
app.include_router(follow_router, prefix="/api/v1")
app.include_router(reading_router, prefix="/api/v1")
app.include_router(social_router, prefix="/api/v1")
