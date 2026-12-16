"""Seed script to populate dummy users into the database.

Usage:
    python -m core.auth.seed_users

This reads ``core/auth/dummy_users.json`` and inserts each user into MongoDB
using bcrypt-hashed passwords. Existing users (by username) are skipped so the
script is safe to re-run.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

from .models import User
from .schemas import UserCreate
from ..database import AsyncSessionLocal
from .services import create_user, get_user_by_username

logger = logging.getLogger(__name__)

DUMMY_USERS_FILE = Path(__file__).resolve().parent / "dummy_users.json"


async def seed_users() -> None:
    """Load dummy users from ``dummy_users.json`` into MongoDB."""
    with DUMMY_USERS_FILE.open("r", encoding="utf-8") as fh:
        data = json.load(fh)

    users = data.get("users", [])
    if not users:
        logger.warning("No users found in %s", DUMMY_USERS_FILE)
        return

    async with AsyncSessionLocal() as session:
        for entry in users:
            existing = await get_user_by_username(session, entry["username"])
            if existing:
                logger.info("Skipping existing user: %s", entry["username"])
                continue

            user_in = UserCreate(
                email=entry["email"],
                username=entry["username"],
                full_name=entry.get("full_name"),
                password=entry["password"],
            )
            try:
                user = await create_user(session, user_in)
                await session.commit()
                logger.info(
                    "Created user: %s (id=%s, superuser=%s)",
                    user.username,
                    user.id,
                    user.is_superuser,
                )
            except Exception as exc:  # noqa: BLE001
                await session.rollback()
                logger.error("Failed to create user %s: %s", entry["username"], exc)

    logger.info("Dummy user seeding complete.")


if __name__ == "__main__":
    import asyncio

    logging.basicConfig(level=logging.INFO)
    asyncio.run(seed_users())
