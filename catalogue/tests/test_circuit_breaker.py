"""Unit tests for catalogue.circuit_breaker - no database required."""

import pytest

from catalogue.circuit_breaker import CircuitBreaker, CircuitBreakerOpenError


class TestCircuitBreaker:
    def test_allows_calls_when_closed(self):
        cb = CircuitBreaker("test", failure_threshold=3, recovery_timeout=1.0)
        calls = []

        def func():
            calls.append(1)
            return "ok"

        result = cb.call(func)
        assert result == "ok"
        assert len(calls) == 1
        assert cb._state.name == "CLOSED"

    def test_opens_after_threshold_failures(self):
        cb = CircuitBreaker("test", failure_threshold=2, recovery_timeout=1.0)

        def failing_func():
            raise ValueError("boom")

        for _ in range(2):
            with pytest.raises(ValueError):
                cb.call(failing_func)

        assert cb._state.name == "OPEN"

    def test_rejects_calls_when_open(self):
        cb = CircuitBreaker("test", failure_threshold=1, recovery_timeout=60.0)

        def failing_func():
            raise ValueError("boom")

        with pytest.raises(ValueError):
            cb.call(failing_func)

        # Now circuit is open
        with pytest.raises(CircuitBreakerOpenError):
            cb.call(failing_func)

    def test_recovers_after_timeout(self):
        cb = CircuitBreaker("test", failure_threshold=1, recovery_timeout=0.1)

        def failing_func():
            raise ValueError("boom")

        def working_func():
            return "ok"

        with pytest.raises(ValueError):
            cb.call(failing_func)

        assert cb._state.name == "OPEN"

        # Wait for recovery timeout
        import time

        time.sleep(0.15)

        # Should transition to half-open and allow the call
        result = cb.call(working_func)
        assert result == "ok"
        assert cb._state.name == "CLOSED"

    def test_async_call(self):
        import asyncio

        cb = CircuitBreaker("test", failure_threshold=3, recovery_timeout=1.0)

        async def async_func():
            return "async ok"

        result = asyncio.run(cb.call_async(async_func))
        assert result == "async ok"
