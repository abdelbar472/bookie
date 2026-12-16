"""One engine / one database for the whole modular monolith.

Each module keeps ownership of its own tables; importing the model modules
here registers every table in the shared SQLModel metadata so a single
``create_all`` at startup is enough.
"""

import sqlite3
from pathlib import Path

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlmodel import SQLModel

from .config import settings


def ensure_database_directory() -> None:
    """Recreate the SQLite parent directory if it was removed at runtime."""
    url = settings.DATABASE_URL
    for prefix in ("sqlite+aiosqlite:///", "sqlite:///"):
        if url.startswith(prefix):
            Path(url[len(prefix) :]).parent.mkdir(parents=True, exist_ok=True)
            return


ensure_database_directory()

# Register module-owned tables in the shared metadata.
from .auth import models as auth_models  # noqa: F401
from .follow import models as follow_models  # noqa: F401
from .reading import models as reading_models  # noqa: F401
from .social import models as social_models  # noqa: F401
from .user import models as user_models  # noqa: F401

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    connect_args={"check_same_thread": False, "timeout": 30},
)


@event.listens_for(engine.sync_engine, "connect")
def _configure_sqlite_connection(dbapi_connection, connection_record) -> None:
    """Keep the DB usable when the data dir disappears or two processes share it."""
    ensure_database_directory()
    if not settings.DATABASE_URL.startswith("sqlite"):
        return
    try:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()
    except sqlite3.OperationalError:
        # A transient lock during startup is fine; the next connection retries.
        pass


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def _migrate_user_profiles_table() -> None:
    """Best-effort SQLite migration for legacy user_profiles schema."""
    async with engine.begin() as conn:
        result = await conn.execute(text("PRAGMA table_info(user_profiles)"))
        columns = {row[1] for row in result.fetchall()}

        if not columns:
            return

        for column in ("profile_picture", "location", "website"):
            if column not in columns:
                await conn.execute(
                    text(f"ALTER TABLE user_profiles ADD COLUMN {column} VARCHAR(255)")
                )

        if "avatar_url" in columns:
            await conn.execute(
                text(
                    """
                    UPDATE user_profiles
                    SET profile_picture = avatar_url
                    WHERE profile_picture IS NULL
                      AND avatar_url IS NOT NULL
                    """
                )
            )


async def create_db_and_tables() -> None:
    """Create all module tables (once) and apply in-place SQLite migrations."""
    ensure_database_directory()
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
    await _migrate_user_profiles_table()


async def get_session():
    """FastAPI dependency: one request-scoped session shared by all modules."""
    async with AsyncSessionLocal() as session:
        yield session
