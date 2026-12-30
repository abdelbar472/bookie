"""Predefined user personas and helpers to test the full Bookie stack.

Each persona is a realistic user with distinct credentials, reading preferences,
and behavior patterns. Helpers let you:

* Seed all personas into the database (idempotent).
* Obtain an authenticated HTTP client / bearer token for any persona.
* Run a complete user flow (auth -> social -> reading -> follow) as any persona.
* Run every persona sequentially to catch multi-user collisions.

Example::

    from core.testing import seed_personas, authenticate_persona, run_persona_flow
    import asyncio

    async def main():
        await seed_personas()                       # create users in the DB
        token = await authenticate_persona("bob_critic")  # bearer token
        await run_persona_flow("bob_critic", base_url="http://127.0.0.1:8000")

    asyncio.run(main())
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..database import AsyncSessionLocal, engine
from ..auth.models import User
from ..auth.schemas import UserCreate
from ..auth.services import create_user, get_user_by_username


# ---------------------------------------------------------------------------
# Persona definitions
# ---------------------------------------------------------------------------


@dataclass
class Persona:
    """A predefined test user with distinct identity and behavior."""

    key: str                      # internal identifier, e.g. "alice_reader"
    username: str
    email: str
    password: str
    full_name: str
    bio: str
    is_superuser: bool = False
    # ISBNs / book refs this persona interacts with during tests
    books: list[str] = field(default_factory=list)
    # Shelf names this persona creates
    shelves: list[tuple[str, str]] = field(default_factory=list)  # (name, visibility)
    # Users this persona follows (by persona key)
    follows: list[str] = field(default_factory=list)


PERSONAS: list[Persona] = [
    Persona(
        key="alice_reader",
        username="alice_reader",
        email="alice.reader@example.com",
        password="password123",
        full_name="Alice Reader",
        bio="Casual fiction reader. I love a good mystery and share my shelves publicly.",
        books=["9780061120084", "9780451524935", "9780743273565"],  # Mockingjay, Fahrenheit 451, Gatsby
        shelves=[("Favorites", "public", "My all-time favorite reads"), ("To Read", "public", "Books I plan to read next")],
        follows=["bob_critic", "carol_collector"],
    ),
    Persona(
        key="bob_critic",
        username="bob_critic",
        email="bob.critic@example.com",
        password="password123",
        full_name="Bob Critic",
        bio="Amateur book critic. I rate harshly and write long, spoiler-free reviews.",
        is_superuser=False,
        books=["9780451524935", "9780743273565", "9780141439518"],  # Fahrenheit 451, Gatsby, Jane Eyre
        shelves=[("5-Star Reads", "public", "Books I rated 5 stars")],
        follows=["alice_reader", "dave_social"],
    ),
    Persona(
        key="carol_collector",
        username="carol_collector",
        email="carol.collector@example.com",
        password="password123",
        full_name="Carol Collector",
        bio="Book collector and completionist. I track every edition and page I read.",
        books=["9780743273565", "9780141439518", "9780061120084"],  # Gatsby, Jane Eyre, Mockingjay
        shelves=[("Hardcovers", "private", "My hardcover collection")],  # private shelf to test visibility
        follows=["alice_reader"],
    ),
    Persona(
        key="dave_social",
        username="dave_social",
        email="dave.social@example.com",
        password="password123",
        full_name="Dave Social",
        bio="Social reader. I follow everyone, like every review, and keep my shelves open.",
        books=["9780061120084", "9780451524935"],
        shelves=[("Community Picks", "public", "Books recommended by the community")],
        follows=["alice_reader", "bob_critic", "carol_collector", "emma_newbie"],
    ),
    Persona(
        key="emma_newbie",
        username="emma_newbie",
        email="emma.newbie@example.com",
        password="password123",
        full_name="Emma Newbie",
        bio="New to Bookie. Still figuring out how shelves work.",
        books=[],
        shelves=[],
        follows=[],
    ),
    Persona(
        key="admin",
        username="admin",
        email="admin@example.com",
        password="admin123",
        full_name="System Admin",
        bio="Administrator account. Can do anything.",
        is_superuser=True,
        books=["9780451524935"],
        shelves=[("Admin Shelf", "public", "Admin-curated shelf")],
        follows=["alice_reader"],
    ),
]


PERSONA_MAP = {p.key: p for p in PERSONAS}


def get_persona(key: str) -> Persona:
    """Return the persona for *key*, raising KeyError if unknown."""
    if key not in PERSONA_MAP:
        raise KeyError(f"Unknown persona '{key}'. Available: {list(PERSONA_MAP)}")
    return PERSONA_MAP[key]


# ---------------------------------------------------------------------------
# Database seeding
# ---------------------------------------------------------------------------


async def _ensure_persona(session: AsyncSession, persona: Persona) -> User:
    """Create *persona* in the DB if it does not already exist."""
    existing = await get_user_by_username(session, persona.username)
    if existing:
        return existing

    user_in = UserCreate(
        email=persona.email,
        username=persona.username,
        full_name=persona.full_name,
        password=persona.password,
    )
    user = await create_user(session, user_in)
    # Manually set is_superuser (UserCreate doesn't expose it).
    user.is_superuser = persona.is_superuser
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def seed_personas(reset: bool = False) -> list[User]:
    """Insert every persona into the database (idempotent).

    Args:
        reset: If True, drop and recreate all tables first. Required when
          migrating from an older integer-ID schema to UUIDs, because SQLite
          cannot alter a primary key column type in place.

    Returns the list of created / existing :class:`User` rows.
    """
    if reset:
        await reset_database()

    created: list[User] = []
    async with AsyncSessionLocal() as session:
        for persona in PERSONAS:
            user = await _ensure_persona(session, persona)
            created.append(user)
    return created


async def reset_database() -> None:
    """Drop all tables and recreate them with the current UUID schema.

    Use this when switching from an older integer-ID database to the UUID
    schema, since SQLite cannot change a primary key column type in place.
    Drops and recreates all tables in place (does not delete the DB file),
    so it works even while the server is running.
    """
    from sqlmodel import SQLModel

    # Re-import model modules so they are registered in the shared metadata.
    from core.auth import models as auth_models  # noqa: F401
    from core.follow import models as follow_models  # noqa: F401
    from core.reading import models as reading_models  # noqa: F401
    from core.social import models as social_models  # noqa: F401
    from core.user import models as user_models  # noqa: F401

    # Dispose the engine so no connections hold the file open.
    await engine.dispose()

    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.drop_all)
        await conn.run_sync(SQLModel.metadata.create_all)


# ---------------------------------------------------------------------------
# HTTP authentication helpers
# ---------------------------------------------------------------------------


class PersonaClient:
    """A thin urllib client authenticated as a single persona."""

    def __init__(self, base_url: str, access_token: str, refresh_token: str):
        self.base_url = base_url.rstrip("/")
        self.access_token = access_token
        self.refresh_token = refresh_token

    @property
    def token(self) -> str:
        """Backwards-compatible alias for the access token."""
        return self.access_token

    def _headers(self, *, content_type: bool = False) -> dict[str, str]:
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {self.access_token}",
        }
        if content_type:
            headers["Content-Type"] = "application/json"
        return headers

    def request(
        self,
        path: str,
        *,
        method: str = "GET",
        payload: Optional[dict] = None,
        timeout: float = 15.0,
    ) -> tuple[int, dict]:
        url = self.base_url + path
        data = None
        headers = self._headers(content_type=payload is not None)
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as response:
                body = response.read()
                status = response.status
        except urllib.error.HTTPError as exc:
            body = exc.read()
            status = exc.code
        try:
            parsed = json.loads(body) if body else {}
        except (json.JSONDecodeError, ValueError):
            parsed = {"_raw": body.decode("utf-8", errors="replace")}
        return status, parsed

    def get(self, path: str, **kwargs) -> tuple[int, dict]:
        return self.request(path, method="GET", **kwargs)

    def post(self, path: str, payload: Optional[dict] = None, **kwargs) -> tuple[int, dict]:
        return self.request(path, method="POST", payload=payload, **kwargs)

    def put(self, path: str, payload: Optional[dict] = None, **kwargs) -> tuple[int, dict]:
        return self.request(path, method="PUT", payload=payload, **kwargs)

    def patch(self, path: str, payload: Optional[dict] = None, **kwargs) -> tuple[int, dict]:
        return self.request(path, method="PATCH", payload=payload, **kwargs)

    def delete(self, path: str, **kwargs) -> tuple[int, dict]:
        return self.request(path, method="DELETE", **kwargs)


async def authenticate_persona(key: str, base_url: str) -> PersonaClient:
    """Log in as *persona* and return an authenticated :class:`PersonaClient`."""
    persona = get_persona(key)
    status, data = _http_post(
        base_url,
        "/api/v1/login",
        {"username": persona.username, "password": persona.password},
    )
    if status not in (200, 201):
        raise RuntimeError(
            f"Login failed for persona '{key}' ({status}): {data}"
        )
    access_token = data.get("access_token")
    refresh_token = data.get("refresh_token")
    if not access_token or not refresh_token:
        raise RuntimeError(
            f"No tokens in login response for '{key}': {data}"
        )
    return PersonaClient(base_url, access_token, refresh_token)


def _http_post(base_url: str, path: str, payload: dict, timeout: float = 15.0) -> tuple[int, dict]:
    url = base_url.rstrip("/") + path
    data = json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            body = response.read()
            status = response.status
    except urllib.error.HTTPError as exc:
        body = exc.read()
        status = exc.code
    try:
        parsed = json.loads(body) if body else {}
    except (json.JSONDecodeError, ValueError):
        parsed = {"_raw": body.decode("utf-8", errors="replace")}
    return status, parsed


# ---------------------------------------------------------------------------
# Full user flow per persona
# ---------------------------------------------------------------------------


async def run_persona_flow(key: str, base_url: str, verbose: bool = True) -> dict:
    """Exercise the full application stack as *persona*.

    Steps covered:
      1. Login (bearer token)
      2. Get / update profile
      3. Follow other personas
      4. Like / rate a book
      5. Create a review + reply
      6. Like a review
      7. Create shelves (public + private), add items, toggle visibility
      8. Record reading progress + quotes
      9. View recommendations

    Returns a dict of step -> (status, response) so callers can assert.
    """
    persona = get_persona(key)
    client = await authenticate_persona(key, base_url)
    results: dict[str, tuple[int, dict]] = {}

    def record(step: str, status: int, data: dict) -> None:
        results[step] = (status, data)
        if verbose:
            ok = 200 <= status < 300
            print(f"  [{key}] {step}: {status} {'OK' if ok else 'FAIL'}")

    # 1. Auth / profile
    status, me = client.get("/api/v1/me")
    record("get_me", status, me)
    user_id = me.get("id")

    status, updated = client.patch(
        "/api/v1/me", payload={"bio": persona.bio, "location": "Test City", "website": None}
    )
    record("update_profile", status, updated)

    # 2. Follow other personas (lookup UUID by username first)
    for follow_key in persona.follows:
        followee = get_persona(follow_key)
        # Look up the followee's UUID via the public profile endpoint
        status_lookup, followee_profile = client.get(f"/api/v1/users/{followee.username}")
        if status_lookup == 200 and followee_profile.get("id"):
            followee_id = str(followee_profile["id"])
            status, _ = client.post(f"/api/v1/follow/{followee_id}")
            record(f"follow_{followee.username}", status, {})
        else:
            record(f"follow_{followee.username}", status_lookup, followee_profile)

    # 3. Social: like, rate, review
    first_book_liked = False
    for isbn in persona.books[:2]:
        status, _ = client.post(f"/api/v1/social/likes/{isbn}")
        record(f"like_{isbn}", status, {})
        if status not in (200, 201):
            continue  # Book may not exist; skip rating too
        if isbn == persona.books[0]:
            first_book_liked = True

        status, _ = client.put(
            f"/api/v1/social/ratings/{isbn}", payload={"rating": 4.5}
        )
        record(f"rate_{isbn}", status, {})

    # Create a review on the first book (only if book verification passed)
    review_id: Optional[str] = None
    if persona.books and first_book_liked:
        isbn = persona.books[0]
        status, review = client.post(
            "/api/v1/social/reviews",
            payload={
                "isbn": isbn,
                "title": f"{persona.full_name}'s thoughts on {isbn}",
                "content": f"A review written by {persona.full_name} as part of automated persona testing.",
            },
        )
        record(f"create_review_{isbn}", status, review)
        review_id = str(review.get("id")) if status in (200, 201) and review.get("id") else None

    if review_id:
        # Reply to own review
        status, reply = client.post(
            f"/api/v1/social/reviews/{review_id}/replies",
            payload={"title": "Follow-up", "content": "Adding a reply to my own review."},
        )
        record(f"reply_review_{review_id}", status, reply)

        # Like own review
        status, _ = client.post(f"/api/v1/social/reviews/{review_id}/likes")
        record(f"like_review_{review_id}", status, {})

    # 4. Shelves (public + private), toggle visibility
    created_shelf_id: Optional[str] = None
    for name, visibility, description in persona.shelves:
        status, shelf = client.post(
            "/api/v1/social/shelves",
            payload={"name": name, "visibility": visibility, "description": description},
        )
        if status == 409:
            # Shelf already exists from a previous run; look it up
            status, shelves = client.get("/api/v1/social/shelves/me")
            if status == 200:
                for s in shelves:
                    if s.get("name") == name:
                        shelf = s
                        status = 200
                        break
        record(f"create_shelf_{name}", status, shelf)
        if status in (200, 201) and shelf.get("id") and created_shelf_id is None:
            created_shelf_id = str(shelf["id"])

    # Toggle visibility on the first created shelf (tests post-creation change)
    if created_shelf_id:
        current = "public" if persona.shelves and persona.shelves[0][1] == "private" else "private"
        status, updated_shelf = client.patch(
            f"/api/v1/social/shelves/{created_shelf_id}",
            payload={"visibility": current},
        )
        record(f"toggle_shelf_visibility_{created_shelf_id}", status, updated_shelf)

    # Add items to the shelf
    if created_shelf_id and first_book_liked:
        for isbn in persona.books[:1]:
            status, _ = client.post(
                f"/api/v1/social/shelves/{created_shelf_id}/items",
                payload={"isbn": isbn, "position": 1},
            )
            record(f"add_shelf_item_{isbn}", status, {})

    # 5. Reading progress + quote
    if persona.books and first_book_liked:
        isbn = persona.books[0]
        status, _ = client.put(
            f"/api/v1/reading/progress/{isbn}",
            payload={
                "current_page": 42,
                "total_pages": 300,
                "percent": 14.0,
                "status": "reading",
                "read_count": 1,
            },
        )
        record(f"progress_{isbn}", status, {})

        status, quote = client.post(
            "/api/v1/reading/quotes",
            payload={
                "isbn": isbn,
                "content": "A memorable quote from persona testing.",
                "page": 42,
                "is_public": True,
            },
        )
        record(f"create_quote_{isbn}", status, quote)

    # View a book (recommendation signal)
    if persona.books and first_book_liked:
        status, _ = client.post(f"/api/v1/reading/view/{persona.books[0]}")
        record(f"view_book_{persona.books[0]}", status, {})

    # 6. Recommendations
    status, recs = client.get("/api/v1/reading/recommendations")
    record("get_recommendations", status, recs)

    # 7. Follow stats
    if user_id:
        status, stats = client.get(f"/api/v1/users/{user_id}/follow-stats")
        record("follow_stats", status, stats)

    # 8. Logout
    status, _ = client.post("/api/v1/logout", payload={"refresh_token": client.refresh_token})
    record("logout", status, {})

    return results


async def run_all_personas(base_url: str, verbose: bool = True) -> dict[str, dict]:
    """Run :func:`run_persona_flow` for every persona, in order.

    Returns a mapping of persona key -> step results.
    """
    all_results: dict[str, dict] = {}
    for persona in PERSONAS:
        if verbose:
            print(f"\n=== Running flow for persona: {persona.key} ({persona.full_name}) ===")
        all_results[persona.key] = await run_persona_flow(persona.key, base_url, verbose=verbose)
    return all_results


# ---------------------------------------------------------------------------
# Convenience sync wrappers (for scripts / CLI)
# ---------------------------------------------------------------------------


def seed_personas_sync(reset: bool = False) -> list[User]:
    """Synchronous wrapper around :func:`seed_personas`."""
    import asyncio

    return asyncio.run(seed_personas(reset=reset))


def run_persona_flow_sync(key: str, base_url: str, verbose: bool = True) -> dict:
    """Synchronous wrapper around :func:`run_persona_flow`."""
    import asyncio

    return asyncio.run(run_persona_flow(key, base_url, verbose=verbose))


def run_all_personas_sync(base_url: str, verbose: bool = True) -> dict[str, dict]:
    """Synchronous wrapper around :func:`run_all_personas`."""
    import asyncio

    return asyncio.run(run_all_personas(base_url, verbose=verbose))


# ---------------------------------------------------------------------------
# Convenience sync wrappers (for scripts / CLI)
# ---------------------------------------------------------------------------


def seed_personas_sync() -> list[User]:
    """Synchronous wrapper around :func:`seed_personas`."""
    import asyncio

    return asyncio.run(seed_personas())


def run_persona_flow_sync(key: str, base_url: str, verbose: bool = True) -> dict:
    """Synchronous wrapper around :func:`run_persona_flow`."""
    import asyncio

    return asyncio.run(run_persona_flow(key, base_url, verbose=verbose))


def run_all_personas_sync(base_url: str, verbose: bool = True) -> dict[str, dict]:
    """Synchronous wrapper around :func:`run_all_personas`."""
    import asyncio

    return asyncio.run(run_all_personas(base_url, verbose=verbose))
