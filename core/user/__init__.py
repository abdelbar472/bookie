"""User module (profiles).

Public interface for other modules: :mod:`core.user.services`.
HTTP adapter: :mod:`core.user.routers`.
"""

from . import services

__all__ = ["services"]
