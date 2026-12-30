#!/usr/bin/env python3
"""
Persona-based end-to-end test runner for Bookie.

Seeds predefined user personas into the database, then exercises the full
application stack (auth, social, reading, follow) as each persona against a
running Bookie core server.

Usage:
    # 1. Start the core server (separate terminal):
    #    uvicorn core.main:app --reload --port 8000
    #
    # 2. Run the persona tests:
    #    python scripts/test_personas.py --base-url http://127.0.0.1:8000
    #
    # 3. Run with a specific persona only:
    #    python scripts/test_personas.py --persona alice_reader
    #
    # 4. Seed personas into the DB without running flows:
    #    python scripts/test_personas.py --seed-only
"""

from __future__ import annotations

import argparse
import sys
import time
from typing import Optional

from core.testing import (
    PERSONAS,
    reset_database,
    seed_personas,
    run_persona_flow,
    run_all_personas,
    seed_personas_sync,
    run_persona_flow_sync,
    run_all_personas_sync,
)


def _wait_for_server(base_url: str, timeout: float = 30.0) -> bool:
    """Poll /health until the core server responds or timeout elapses."""
    import urllib.request
    import urllib.error

    url = base_url.rstrip("/") + "/api/v1/health"
    started = time.time()
    while time.time() - started < timeout:
        try:
            with urllib.request.urlopen(url, timeout=2.0) as resp:
                if resp.status == 200:
                    return True
        except (urllib.error.URLError, OSError):
            pass
        time.sleep(1.0)
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base-url",
        default="http://127.0.0.1:8000",
        help="Bookie core API base URL (default: http://127.0.0.1:8000)",
    )
    parser.add_argument(
        "--persona",
        choices=[p.key for p in PERSONAS] + ["all"],
        default="all",
        help="Run flow for a specific persona, or 'all' (default: all)",
    )
    parser.add_argument(
        "--seed-only",
        action="store_true",
        help="Only seed personas into the database; do not run flows",
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Reset the database (delete old DB + recreate tables) before seeding. "
          "Required when migrating from integer-ID schema to UUIDs.",
    )
    parser.add_argument(
        "--no-wait",
        action="store_true",
        help="Do not wait for the server to become available",
    )
    args = parser.parse_args()

    # ── 1. Seed personas into the database ──────────────────────────────
    print("Seeding personas into the database…")
    try:
        import asyncio
        users = asyncio.run(seed_personas(reset=args.reset))
        print(f"  Seeded {len(users)} users:")
        for u in users:
            print(f"    - {u.username} (id={u.id}, superuser={u.is_superuser})")
    except Exception as exc:
        print(f"  ERROR seeding personas: {exc}")
        return 1

    if args.seed_only:
        print("\nSeed-only mode complete.")
        return 0

    # ── 2. Wait for the server ──────────────────────────────────────────
    if not args.no_wait:
        print(f"\nWaiting for core server at {args.base_url}…")
        if not _wait_for_server(args.base_url):
            print(f"  ERROR: Server at {args.base_url} did not respond to /health.")
            print("  Start it with: uvicorn core.main:app --reload --port 8000")
            return 1
        print("  Server is up.")

    # ── 3. Run persona flows ────────────────────────────────────────────
    if args.persona == "all":
        print(f"\nRunning flows for all {len(PERSONAS)} personas…")
        all_results = run_all_personas_sync(args.base_url, verbose=True)

        # Summary report
        print("\n" + "=" * 70)
        print("PERSONA TEST SUMMARY")
        print("=" * 70)
        total_steps = 0
        failed_steps = 0
        for key, results in all_results.items():
            steps = list(results.values())
            fails = [s for s in steps if not (200 <= s[0] < 300)]
            total_steps += len(steps)
            failed_steps += len(fails)
            status = "PASS" if not fails else f"FAIL ({len(fails)} step(s))"
            print(f"  {key:20s} -> {status}")
            for step_name, (status_code, data) in results.items():
                if not (200 <= status_code < 300):
                    print(f"      X {step_name}: {status_code}")

        print("-" * 70)
        print(f"Total steps: {total_steps}, Failed: {failed_steps}")
        if failed_steps == 0:
            print("All persona flows PASSED.")
            return 0
        else:
            print(f"{failed_steps} step(s) FAILED.")
            return 1
    else:
        print(f"\nRunning flow for persona: {args.persona}")
        results = run_persona_flow_sync(args.persona, args.base_url, verbose=True)
        fails = [
            (name, code)
            for name, (code, _data) in results.items()
            if not (200 <= code < 300)
        ]
        print("-" * 70)
        if not fails:
            print(f"Persona '{args.persona}' flow PASSED.")
            return 0
        else:
            print(f"Persona '{args.persona}' flow FAILED ({len(fails)} step(s)):")
            for name, code in fails:
                print(f"  X {name}: {code}")
            return 1


if __name__ == "__main__":
    sys.exit(main())
