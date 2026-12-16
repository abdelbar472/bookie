"""Pytest configuration for catalogue tests."""

import pytest


try:
    import mongomock  # noqa: F401

    HAS_MONGMOCK = True
except ImportError:
    HAS_MONGMOCK = False


pytestmark = [
    pytest.mark.skipif(
        not HAS_MONGMOCK,
        reason="mongomock not installed; install with pip install mongomock",
    )
]
