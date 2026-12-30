"""Example tests using personas to exercise the full Bookie stack.

These tests require the core API server to be running at
``http://127.0.0.1:8000`` (set via ``--base-url`` if different).

Run with::

    pytest core/tests/test_persona_flows.py -v --base-url http://127.0.0.1:8000
"""

from __future__ import annotations

from core.testing import get_persona, PERSONAS


def test_personas_are_defined():
    """Sanity check: we have multiple distinct personas."""
    keys = {p.key for p in PERSONAS}
    assert {"alice_reader", "bob_critic", "carol_collector", "dave_social", "emma_newbie", "admin"} <= keys


def test_each_persona_has_unique_username():
    usernames = [p.username for p in PERSONAS]
    assert len(usernames) == len(set(usernames))


def test_persona_books_are_isbns():
    for persona in PERSONAS:
        for isbn in persona.books:
            assert isinstance(isbn, str) and len(isbn) >= 3


def test_persona_shelves_have_valid_visibility():
    for persona in PERSONAS:
        for shelf in persona.shelves:
            visibility = shelf[1]
            assert visibility in ("private", "public")
            if len(shelf) > 2:
                assert isinstance(shelf[2], str)  # description
                assert len(shelf[2]) <= 500


def test_get_persona_unknown_raises():
    try:
        get_persona("nonexistent_persona")
    except KeyError:
        pass
    else:
        raise AssertionError("Expected KeyError for unknown persona key")
