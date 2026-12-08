"""Backwards-compatible alias for :mod:`catalogue.external`.

The original project misspelled this file as ``extrenal.py``. The real
implementation now lives in ``external.py``; this shim keeps old imports
working without maintaining two copies.
"""

from .external import *  # noqa: F401,F403
from .external import __all__  # noqa: F401
