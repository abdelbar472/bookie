"""Simple circuit breaker for external source fetches.

Prevents cascading failures when an external source is down or slow.
After a configurable number of failures, the circuit opens and all
calls immediately fail for a cool-down period.
"""

import time
from enum import Enum
from threading import Lock
from typing import Callable, Any, Optional


class CircuitState(Enum):
    CLOSED = "closed"      # Normal operation
    OPEN = "open"          # Failing, reject calls
    HALF_OPEN = "half_open"  # Testing if service recovered


class CircuitBreaker:
    def __init__(
        self,
        name: str,
        failure_threshold: int = 5,
        recovery_timeout: float = 30.0,
        expected_exception: type = Exception,
    ):
        self.name = name
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self.expected_exception = expected_exception
        self._state = CircuitState.CLOSED
        self._failures = 0
        self._last_failure_time: Optional[float] = None
        self._lock = Lock()

    def call(self, func: Callable, *args, **kwargs) -> Any:
        with self._lock:
            if self._state == CircuitState.OPEN:
                if time.time() - self._last_failure_time > self.recovery_timeout:
                    self._state = CircuitState.HALF_OPEN
                else:
                    raise CircuitBreakerOpenError(self.name)

        try:
            result = func(*args, **kwargs)
        except self.expected_exception as exc:
            self._record_failure()
            raise exc
        else:
            self._record_success()
            return result

    async def call_async(self, func: Callable, *args, **kwargs) -> Any:
        with self._lock:
            if self._state == CircuitState.OPEN:
                if time.time() - self._last_failure_time > self.recovery_timeout:
                    self._state = CircuitState.HALF_OPEN
                else:
                    raise CircuitBreakerOpenError(self.name)

        try:
            result = await func(*args, **kwargs)
        except self.expected_exception as exc:
            self._record_failure()
            raise exc
        else:
            self._record_success()
            return result

    def _record_failure(self) -> None:
        with self._lock:
            self._failures += 1
            self._last_failure_time = time.time()
            if self._failures >= self.failure_threshold:
                self._state = CircuitState.OPEN

    def _record_success(self) -> None:
        with self._lock:
            self._failures = 0
            self._state = CircuitState.CLOSED


class CircuitBreakerOpenError(Exception):
    def __init__(self, name: str):
        super().__init__(f"Circuit breaker '{name}' is open")
        self.name = name


# Circuit breakers per external source
google_books_breaker = CircuitBreaker(
    "google_books", failure_threshold=5, recovery_timeout=30.0
)
openlibrary_breaker = CircuitBreaker(
    "openlibrary", failure_threshold=5, recovery_timeout=30.0
)
internet_archive_breaker = CircuitBreaker(
    "internet_archive", failure_threshold=5, recovery_timeout=30.0
)
wikipedia_breaker = CircuitBreaker(
    "wikipedia", failure_threshold=5, recovery_timeout=30.0
)
