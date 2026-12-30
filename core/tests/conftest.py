"""Pytest fixtures and helpers for Bookie core testing using personas.

Usage in a test module::

    from core.testing.conftest import persona_client, all_personas  # noqa: F401

    def test_alice_can_like_a_book(persona_client):
        client = persona_client("alice_reader")
        status, data = client.post("/api/v1/social/likes/9780451524935")
        assert status in (200, 201)
"""

from __future__ import annotations

import asyncio
from typing import Callable

import pytest

from core.testing import (
    PERSONAS,
    reset_database,
    seed_personas,
    authenticate_persona,
    PersonaClient,
)


@pytest.fixture(scope="session")
def event_loop():
    """Create an event loop for the session (needed for async fixtures)."""
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(scope="session", autouse=True)
def _seed_personas(event_loop):
    """Reset the database and seed all personas into the DB once per test session."""
    event_loop.run_until_complete(reset_database())
    event_loop.run_until_complete(seed_personas())


@pytest.fixture
def persona_client() -> Callable[[str], PersonaClient]:
    """Return a factory that creates an authenticated :class:`PersonaClient`
    for the given persona key.

    Example::

        def test_something(persona_client):
            client = persona_client("bob_critic")
            status, data = client.get("/api/v1/me")
            assert status == 200
    """

    def _factory(key: str, base_url: str = "http://127.0.0.1:8000") -> PersonaClient:
        return asyncio.get_event_loop().run_until_complete(
            authenticate_persona(key, base_url)
        )

    return _factory


@pytest.fixture(params=[p.key for p in PERSONAS])
def all_personas(request, persona_client):
    """Parametrised fixture yielding an authenticated client for each persona."""
    return persona_client(request.param)


__all__ = ["persona_client", "all_personas", "PERSONAS"]
