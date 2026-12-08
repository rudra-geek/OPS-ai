"""Redis-backed fast store with automatic in-memory fallback.

Provides:
- JSON/string caching
- Per-user sliding/fixed-window rate-limit counters
- Logged-out / revoked JWT tracking
- Distributed task locks so two workers do not execute the same job
"""

from __future__ import annotations

import json
import os
import threading
import time
from typing import Any

import redis.asyncio as aioredis


class RedisStore:
    """Async Redis client with transparent in-memory TTL fallback."""

    def __init__(self, redis_url: str | None = None) -> None:
        self.redis_url = redis_url or os.getenv("REDIS_URL", "redis://localhost:6379/0")
        self._client: aioredis.Redis | None = None
        self._use_memory = os.getenv("OPSAI_FORCE_MEMORY_REDIS", "").lower() == "true"
        self._memory: dict[str, tuple[Any, float | None]] = {}
        self._locks: dict[str, tuple[str, float]] = {}
        self._mem_guard = threading.Lock()

    async def _get_client(self) -> aioredis.Redis | None:
        if self._use_memory:
            return None
        if self._client is None:
            try:
                client = aioredis.from_url(
                    self.redis_url,
                    decode_responses=True,
                    socket_connect_timeout=0.5,
                    socket_timeout=0.5,
                )
                await client.ping()
                self._client = client
            except Exception:
                self._use_memory = True
                return None
        return self._client

    def _prune_expired_locked(self, now: float) -> None:
        expired = [k for k, (_, exp) in self._memory.items() if exp is not None and exp <= now]
        for k in expired:
            del self._memory[k]
        expired_locks = [k for k, (_, exp) in self._locks.items() if exp <= now]
        for k in expired_locks:
            del self._locks[k]

    async def set_cache(self, key: str, value: Any, ttl_seconds: int = 60) -> None:
        """Store a JSON-serializable value in cache with TTL."""
        payload = json.dumps(value)
        client = await self._get_client()
        if client is not None:
            try:
                await client.set(key, payload, ex=ttl_seconds)
                return
            except Exception:
                self._use_memory = True

        with self._mem_guard:
            self._memory[key] = (payload, time.monotonic() + ttl_seconds)

    async def get_cache(self, key: str) -> Any | None:
        """Fetch a cached JSON value, or None if missing/expired."""
        client = await self._get_client()
        if client is not None:
            try:
                raw = await client.get(key)
                return json.loads(raw) if raw is not None else None
            except Exception:
                self._use_memory = True

        with self._mem_guard:
            now = time.monotonic()
            self._prune_expired_locked(now)
            item = self._memory.get(key)
            if item is None:
                return None
            return json.loads(item[0])

    async def delete_cache(self, key: str) -> None:
        """Remove a key from cache."""
        client = await self._get_client()
        if client is not None:
            try:
                await client.delete(key)
                return
            except Exception:
                self._use_memory = True

        with self._mem_guard:
            self._memory.pop(key, None)

    async def increment_rate_limit(self, key: str, window_seconds: int = 60) -> tuple[int, int]:
        """Increment a rate-limit counter and return (current_count, ttl_remaining)."""
        client = await self._get_client()
        if client is not None:
            try:
                pipe = client.pipeline()
                pipe.incr(key)
                pipe.ttl(key)
                count, ttl = await pipe.execute()
                if ttl is None or ttl < 0:
                    await client.expire(key, window_seconds)
                    ttl = window_seconds
                return int(count), int(ttl)
            except Exception:
                self._use_memory = True

        with self._mem_guard:
            now = time.monotonic()
            self._prune_expired_locked(now)
            entry = self._memory.get(key)
            if entry is None:
                expires_at = now + window_seconds
                self._memory[key] = (1, expires_at)
                return 1, window_seconds
            count = int(entry[0]) + 1
            expires_at = entry[1] or (now + window_seconds)
            self._memory[key] = (count, expires_at)
            ttl_remaining = max(1, int(expires_at - now))
            return count, ttl_remaining

    async def revoke_token(self, jti: str, ttl_seconds: int) -> None:
        """Record a logged-out JWT ID until its natural expiration."""
        if ttl_seconds <= 0:
            ttl_seconds = 60
        await self.set_cache(f"revoked_jwt:{jti}", True, ttl_seconds=ttl_seconds)

    async def is_token_revoked(self, jti: str) -> bool:
        """Return True if the JWT ID has been logged out / revoked."""
        return bool(await self.get_cache(f"revoked_jwt:{jti}"))

    async def acquire_lock(self, lock_name: str, owner: str, ttl_seconds: int = 30) -> bool:
        """Acquire a distributed task lock; returns False if already held."""
        lock_key = f"lock:{lock_name}"
        client = await self._get_client()
        if client is not None:
            try:
                acquired = await client.set(lock_key, owner, nx=True, ex=ttl_seconds)
                return bool(acquired)
            except Exception:
                self._use_memory = True

        with self._mem_guard:
            now = time.monotonic()
            self._prune_expired_locked(now)
            if lock_key in self._locks:
                return False
            self._locks[lock_key] = (owner, now + ttl_seconds)
            return True

    async def release_lock(self, lock_name: str, owner: str) -> bool:
        """Release a distributed task lock only if owned by `owner`."""
        lock_key = f"lock:{lock_name}"
        client = await self._get_client()
        if client is not None:
            try:
                current = await client.get(lock_key)
                if current == owner:
                    await client.delete(lock_key)
                    return True
                return False
            except Exception:
                self._use_memory = True

        with self._mem_guard:
            entry = self._locks.get(lock_key)
            if entry is not None and entry[0] == owner:
                del self._locks[lock_key]
                return True
            return False

    async def reset_memory(self) -> None:
        """Clear in-memory state (useful for unit tests)."""
        with self._mem_guard:
            self._memory.clear()
            self._locks.clear()


redis_store = RedisStore()
