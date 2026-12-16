"""Simple in-memory rate limiter for discovery endpoints.

Uses a token-bucket pattern per (endpoint, identifier) key.
Not suitable for multi-process deployments without Redis, but sufficient
for a single-instance discovery service.
"""

import time
from threading import Lock
from typing import Dict, Tuple


class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: float):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[Tuple[str, str], list] = {}
        self._lock = Lock()

    def allow(self, key: str) -> bool:
        now = time.time()
        with self._lock:
            bucket = self._buckets.setdefault(key, [])
            # Remove timestamps outside the window
            bucket[:] = [t for t in bucket if now - t < self.window_seconds]
            if len(bucket) >= self.max_requests:
                return False
            bucket.append(now)
            return True


# Semantic search: 60 requests per minute per IP
search_limiter = RateLimiter(max_requests=60, window_seconds=60.0)
# Recommendations: 30 requests per minute per IP
recommend_limiter = RateLimiter(max_requests=30, window_seconds=60.0)
# RAG: 20 requests per minute per IP (more expensive)
rag_limiter = RateLimiter(max_requests=20, window_seconds=60.0)
# Reindex: 5 requests per minute per IP (most expensive)
reindex_limiter = RateLimiter(max_requests=5, window_seconds=60.0)
