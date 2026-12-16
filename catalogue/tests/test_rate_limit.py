"""Unit tests for catalogue.rate_limit - no database required."""

import time

from catalogue.rate_limit import RateLimiter


class TestRateLimiter:
    def test_allows_requests_under_limit(self):
        rl = RateLimiter(max_requests=3, window_seconds=60.0)
        assert rl.allow("key1") is True
        assert rl.allow("key1") is True
        assert rl.allow("key1") is True

    def test_blocks_requests_over_limit(self):
        rl = RateLimiter(max_requests=2, window_seconds=60.0)
        assert rl.allow("key1") is True
        assert rl.allow("key1") is True
        assert rl.allow("key1") is False

    def test_different_keys_are_independent(self):
        rl = RateLimiter(max_requests=1, window_seconds=60.0)
        assert rl.allow("key1") is True
        assert rl.allow("key1") is False
        assert rl.allow("key2") is True  # Different key

    def test_window_expires(self):
        rl = RateLimiter(max_requests=1, window_seconds=0.1)
        assert rl.allow("key1") is True
        assert rl.allow("key1") is False
        time.sleep(0.15)
        assert rl.allow("key1") is True
