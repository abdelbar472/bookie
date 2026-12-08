"""Auth module.

Public interface for other modules: :mod:`core.auth.services`.
HTTP adapter: :mod:`core.auth.routers`.
"""

from . import services

__all__ = ["services"]
