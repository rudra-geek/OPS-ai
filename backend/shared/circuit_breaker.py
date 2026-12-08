"""Async Circuit Breaker implementation (replaces Resilience4j).

Prevents cascading failures when an AI provider or downstream service
repeatedly fails by tripping to OPEN and serving a fallback response.
"""

from __future__ import annotations

import asyncio
import threading
import time
from enum import Enum
from typing import Awaitable, Callable, TypeVar

T = TypeVar("T")


class CircuitState(str, Enum):
    """Possible states of a circuit breaker."""

    CLOSED = "CLOSED"
    OPEN = "OPEN"
    HALF_OPEN = "HALF_OPEN"


class CircuitBreakerOpenError(RuntimeError):
    """Raised when a call is rejected because the circuit breaker is OPEN."""


class CircuitBreaker:
    """Thread/async-safe circuit breaker with configurable threshold and recovery."""

    def __init__(
        self,
        name: str,
        failure_threshold: int = 3,
        recovery_timeout_seconds: float = 30.0,
    ) -> None:
        self.name = name
        self.failure_threshold = failure_threshold
        self.recovery_timeout_seconds = recovery_timeout_seconds
        self._state = CircuitState.CLOSED
        self._failure_count = 0
        self._opened_at: float = 0.0
        self._lock = threading.Lock()

    @property
    def state(self) -> CircuitState:
        """Current circuit state, transitioning OPEN -> HALF_OPEN after recovery timeout."""
        if (
            self._state == CircuitState.OPEN
            and (time.monotonic() - self._opened_at) >= self.recovery_timeout_seconds
        ):
            return CircuitState.HALF_OPEN
        return self._state

    def status_snapshot(self) -> dict[str, object]:
        """Return diagnostic snapshot for health/monitoring endpoints."""
        return {
            "name": self.name,
            "state": self.state.value,
            "failure_count": self._failure_count,
            "failure_threshold": self.failure_threshold,
            "recovery_timeout_seconds": self.recovery_timeout_seconds,
        }

    async def call(
        self,
        func: Callable[[], Awaitable[T]],
        fallback: Callable[[Exception], Awaitable[T] | T] | None = None,
    ) -> T:
        """Execute `func` through the circuit breaker, invoking `fallback` on failure/open."""
        with self._lock:
            current = self.state
            if current == CircuitState.OPEN:
                err = CircuitBreakerOpenError(f"Circuit '{self.name}' is OPEN")
                if fallback is not None:
                    result = fallback(err)
                    return await result if asyncio.iscoroutine(result) else result
                raise err
            if current == CircuitState.HALF_OPEN:
                self._state = CircuitState.HALF_OPEN

        try:
            result = await func()
        except Exception as exc:
            with self._lock:
                self._failure_count += 1
                if self._failure_count >= self.failure_threshold or self._state == CircuitState.HALF_OPEN:
                    self._state = CircuitState.OPEN
                    self._opened_at = time.monotonic()
            if fallback is not None:
                fb = fallback(exc)
                return await fb if asyncio.iscoroutine(fb) else fb
            raise

        with self._lock:
            self._failure_count = 0
            self._state = CircuitState.CLOSED
        return result

    async def reset(self) -> None:
        """Reset circuit breaker back to CLOSED."""
        with self._lock:
            self._state = CircuitState.CLOSED
            self._failure_count = 0
            self._opened_at = 0.0


class CircuitBreakerRegistry:
    """Holds named circuit breakers across services and AI providers."""

    def __init__(self) -> None:
        self._breakers: dict[str, CircuitBreaker] = {}

    def get(
        self,
        name: str,
        failure_threshold: int = 3,
        recovery_timeout_seconds: float = 30.0,
    ) -> CircuitBreaker:
        """Get or create a named circuit breaker."""
        if name not in self._breakers:
            self._breakers[name] = CircuitBreaker(
                name=name,
                failure_threshold=failure_threshold,
                recovery_timeout_seconds=recovery_timeout_seconds,
            )
        return self._breakers[name]

    def all_snapshots(self) -> list[dict[str, object]]:
        """Return snapshots of all registered circuit breakers."""
        return [cb.status_snapshot() for cb in self._breakers.values()]


circuit_registry = CircuitBreakerRegistry()
