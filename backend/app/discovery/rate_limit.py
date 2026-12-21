from collections import deque
import threading
import time
from typing import Protocol
import uuid

import redis

from app.discovery.base import ConnectorError

_SLIDING_WINDOW_SCRIPT = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
    return 0
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, math.ceil(window * 1000))
return 1
"""


class RateLimiter(Protocol):
    def check(self) -> None:
        ...


class InMemorySlidingWindowLimiter:
    """Process-local fallback used by direct connector construction and tests."""

    def __init__(self, *, limit: int, window_seconds: float = 60.0) -> None:
        self._limit = limit
        self._window = window_seconds
        self._events: deque[float] = deque()
        self._lock = threading.Lock()

    def check(self) -> None:
        now = time.monotonic()
        with self._lock:
            while self._events and self._events[0] <= now - self._window:
                self._events.popleft()
            if len(self._events) >= self._limit:
                raise ConnectorError(
                    "rate_limited",
                    "The provider rate limit was reached. Try again shortly.",
                    retryable=True,
                )
            self._events.append(now)


class RedisSlidingWindowLimiter:
    """Atomic shared limiter backed by Redis.

    Redis is the source of truth across API workers. If Redis is unavailable,
    discovery fails closed rather than bypassing the provider limit.
    """

    def __init__(
        self,
        *,
        client: redis.Redis,
        key: str,
        limit: int,
        window_seconds: float = 60.0,
    ) -> None:
        self._client = client
        self._key = key
        self._limit = max(1, limit)
        self._window = max(1.0, window_seconds)

    def check(self) -> None:
        now = time.time()
        member = f"{now}:{uuid.uuid4().hex}"
        try:
            allowed = self._client.eval(
                _SLIDING_WINDOW_SCRIPT,
                1,
                self._key,
                now,
                self._window,
                self._limit,
                member,
            )
        except redis.RedisError as exc:
            raise ConnectorError(
                "rate_limiter_unavailable",
                "Discovery is temporarily unavailable because shared rate "
                "limiting is unavailable.",
                retryable=True,
            ) from exc
        if int(allowed) != 1:
            raise ConnectorError(
                "rate_limited",
                "The provider rate limit was reached. Try again shortly.",
                retryable=True,
            )
