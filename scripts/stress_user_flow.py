#!/usr/bin/env python3
"""Generate realistic "normal user" traffic against Bookie.

Unlike a health-check hammer, each virtual user logs in and walks a realistic
session through the web app and its BFF endpoints: home -> catalogue -> search
(English and Arabic) -> book detail -> recommendations -> stats/reviews ->
rating/like/progress -> share-card image. Traffic goes through the web service
so request metrics reach Prometheus/Grafana via /api/metrics.

Examples:
  python scripts/stress_user_flow.py --users 3 --cycles 4
  python scripts/stress_user_flow.py --base-url https://nita-solvolytic-robby.ngrok-free.dev --users 2 --cycles 3
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed

USER_AGENT = "BookieStressUser/1.0 (+normal-user-flow)"
DEFAULT_BOOK_SLUG = "batgirl"
DEFAULT_BOOK_REF = "book_1316d72331a9e546"
DEFAULT_COVER = "https://covers.openlibrary.org/b/id/10034176-L.jpg"
SEARCH_TERMS = ("Batgirl", "أولاد حارتنا", "Cameron Stewart", "ميرامار")

PRINT_LOCK = threading.Lock()
STATUS_COUNTS: Counter[int] = Counter()
STEP_COUNTS: Counter[str] = Counter()
LATENCIES: list[float] = []
FAILURES: list[str] = []


def request(
    base: str,
    path: str,
    *,
    method: str = "GET",
    token: str | None = None,
    payload: dict | None = None,
    timeout: float = 20.0,
) -> tuple[int, bytes]:
    url = base.rstrip("/") + path
    data = None
    headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    started = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            status = response.status
            body = response.read()
    except urllib.error.HTTPError as exc:
        status = exc.code
        body = exc.read()
    except Exception as exc:
        raise RuntimeError(f"{method} {path} failed: {exc}") from exc
    finally:
        LATENCIES.append(time.perf_counter() - started)

    STATUS_COUNTS[status] += 1
    return status, body


def login(base: str, username: str, password: str) -> str:
    status, body = request(
        base,
        "/api/bff/core/login",
        method="POST",
        payload={"username": username, "password": password},
    )
    if status not in (200, 201):
        raise RuntimeError(f"login returned {status}: {body[:200]!r}")
    data = json.loads(body)
    token = data.get("access_token") or data.get("token")
    if not token:
        raise RuntimeError(f"login response had no access_token: {data}")
    return token


def user_session(
    worker: int,
    base: str,
    cycles: int,
    delay: float,
    username: str,
    password: str,
    book_slug: str,
    book_ref: str,
) -> None:
    def step(path: str, label: str, **kwargs) -> tuple[int, bytes]:
        try:
            result = request(base, path, **kwargs)
        except RuntimeError as exc:
            with PRINT_LOCK:
                FAILURES.append(f"worker {worker}: {exc}")
            return 0, b""
        STEP_COUNTS[label] += 1
        if result[0] >= 400:
            with PRINT_LOCK:
                FAILURES.append(f"worker {worker}: {label} {path} -> {result[0]}")
        return result

    try:
        token = login(base, username, password)
    except (RuntimeError, json.JSONDecodeError) as exc:
        with PRINT_LOCK:
            FAILURES.append(f"worker {worker}: {exc}")
        return

    status, me_body = step("/api/bff/core/me", "me", token=token)
    try:
        user_id = json.loads(me_body).get("id") if status == 200 else None
    except json.JSONDecodeError:
        user_id = None

    for cycle in range(cycles):
        term = urllib.parse.quote(SEARCH_TERMS[(worker + cycle) % len(SEARCH_TERMS)])
        steps = [
            ("/", "home", {}),
            ("/books", "catalogue", {}),
            (f"/books?search={term}", "search", {}),
            (f"/api/bff/catalogue/books/{urllib.parse.quote(book_slug)}", "book_api", {}),
            (f"/books/{urllib.parse.quote(book_slug)}", "book_page", {}),
            ("/api/bff/core/reading/progress/me", "progress_me", {"token": token}),
            ("/api/bff/core/social/shelves/me?limit=20", "shelves_me", {"token": token}),
            (
                f"/api/bff/core/social/books/{urllib.parse.quote(book_ref)}/stats",
                "book_stats",
                {"token": token},
            ),
            (
                f"/api/bff/core/social/books/{urllib.parse.quote(book_ref)}/reviews?limit=10",
                "reviews",
                {"token": token},
            ),
            (
                "/api/bff/discovery/vectors/recommendations?limit=8"
                + (f"&user_id={user_id}" if user_id else ""),
                "recommendations",
                {"token": token},
            ),
            (
                f"/api/bff/core/social/ratings/{urllib.parse.quote(book_ref)}",
                "rate_book",
                {"method": "PUT", "token": token, "payload": {"rating": 4 + (cycle % 2)}},
            ),
            (
                f"/api/bff/core/social/likes/{urllib.parse.quote(book_ref)}",
                "like_book",
                {"method": "POST", "token": token},
            ),
            (
                f"/api/bff/core/reading/progress/{urllib.parse.quote(book_ref)}",
                "update_progress",
                {
                    "method": "PUT",
                    "token": token,
                    "payload": {"current_page": 25 + cycle * 5, "percent": 45.0, "status": "reading"},
                },
            ),
        ]
        for path, label, options in steps:
            step(path, label, **options)
            if delay:
                time.sleep(delay)

        card = urllib.parse.urlencode(
            {
                "type": "book-finish",
                "title": "Batgirl",
                "author": "Cameron Stewart",
                "username": username,
                "cover": DEFAULT_COVER,
                "rating": "4.5",
                "liked": "1",
            }
        )
        step(f"/api/og/reading-card?{card}", "share_card_image")
        step(f"/share/reading-card?{card}", "share_card_page")
        if delay:
            time.sleep(delay)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:3001", help="Bookie web URL")
    parser.add_argument("--users", type=int, default=3, help="Concurrent virtual users")
    parser.add_argument("--cycles", type=int, default=4, help="Sessions per virtual user")
    parser.add_argument("--delay", type=float, default=0.15, help="Seconds between steps")
    parser.add_argument("--username", default="alice_reader", help="Login username")
    parser.add_argument("--password", default="password123", help="Login password")
    parser.add_argument("--book-slug", default=DEFAULT_BOOK_SLUG, help="Catalogue book slug/id")
    parser.add_argument("--book-ref", default=DEFAULT_BOOK_REF, help="Social/reading book ref (id or ISBN)")
    args = parser.parse_args()

    started = time.perf_counter()
    with ThreadPoolExecutor(max_workers=max(1, args.users)) as pool:
        futures = [
            pool.submit(
                user_session,
                index + 1,
                args.base_url,
                args.cycles,
                args.delay,
                args.username,
                args.password,
                args.book_slug,
                args.book_ref,
            )
            for index in range(max(1, args.users))
        ]
        for future in as_completed(futures):
            future.result()

    elapsed = time.perf_counter() - started
    total = sum(STATUS_COUNTS.values())
    print(f"Bookie normal-user stress: {args.users} users x {args.cycles} cycles in {elapsed:.1f}s")
    print(f"Requests: {total} ({total / elapsed:.1f} req/s)")
    print(f"Statuses: {dict(sorted(STATUS_COUNTS.items()))}")
    if LATENCIES:
        ordered = sorted(LATENCIES)
        p50 = statistics.median(ordered)
        p95 = ordered[min(len(ordered) - 1, int(len(ordered) * 0.95))]
        print(f"Latency: p50={p50 * 1000:.0f}ms p95={p95 * 1000:.0f}ms max={ordered[-1] * 1000:.0f}ms")
    print("Steps: " + ", ".join(f"{name}={count}" for name, count in sorted(STEP_COUNTS.items())))
    if FAILURES:
        print(f"Failures ({len(FAILURES)}):")
        for line in FAILURES[:20]:
            print("  " + line)
        return 1
    print("All steps succeeded.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
