"""Convenience launcher: works from inside the ``discovery`` directory.

Examples::

    python run.py --reload --port 8002
    python run.py --host 127.0.0.1 --port 8002
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import uvicorn  # noqa: E402

from discovery.config import settings  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the standalone discovery service")
    parser.add_argument("--host", default=settings.HTTP_HOST)
    parser.add_argument("--port", type=int, default=settings.HTTP_PORT)
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()

    uvicorn.run(
        "discovery.main:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
    )


if __name__ == "__main__":
    main()
