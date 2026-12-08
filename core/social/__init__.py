"""Social module (likes, ratings, reviews, shelves).

Public interface for other modules: :mod:`core.social.services`.
HTTP adapter: :mod:`core.social.routers`.
"""

from . import services

__all__ = ["services"]
