"""In-memory rate limiting (SEC-06).

State is held per process, which fits the pilot's single back-end instance (spec Section 14).
Running a second instance needs this swapped for a shared store (assumption A-32).
"""

import math
import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable
from functools import lru_cache

from app.core.errors import ApiError

_MAX_KEYS = 50_000


def rate_limited(retry_after: int) -> ApiError:
    seconds = max(1, retry_after)
    minutes = math.ceil(seconds / 60)
    return ApiError(
        429,
        "RATE_LIMITED",
        f"Too many attempts. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
        extra={"retry_after_seconds": seconds},
    )


class RateLimiter:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._locked_until: dict[str, float] = {}

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
            self._locked_until.clear()

    def _prune(self, key: str, window: float, now: float) -> deque[float]:
        events = self._hits[key]
        while events and events[0] <= now - window:
            events.popleft()
        return events

    def _evict_if_large(self, now: float) -> None:
        if len(self._hits) > _MAX_KEYS:
            for key in [k for k, v in self._hits.items() if not v or v[-1] < now - 86_400]:
                del self._hits[key]

    def hit(self, bucket: str, key: str, limit: int, window_seconds: int) -> None:
        """Count one attempt; raise 429 when more than ``limit`` happen inside the window."""
        full = f"{bucket}|{key}"
        with self._lock:
            now = self._clock()
            self._evict_if_large(now)
            events = self._prune(full, window_seconds, now)
            if len(events) >= limit:
                raise rate_limited(math.ceil(events[0] + window_seconds - now))
            events.append(now)

    def ensure_not_locked(self, bucket: str, key: str) -> None:
        full = f"{bucket}|{key}"
        with self._lock:
            until = self._locked_until.get(full)
            if until is None:
                return
            now = self._clock()
            if until > now:
                raise rate_limited(math.ceil(until - now))
            del self._locked_until[full]

    def record_failure(
        self, bucket: str, key: str, limit: int, window_seconds: int, lock_seconds: int
    ) -> bool:
        """Record a failure; lock the key for ``lock_seconds`` once ``limit`` is reached."""
        full = f"{bucket}|{key}"
        with self._lock:
            now = self._clock()
            events = self._prune(full, window_seconds, now)
            events.append(now)
            if len(events) >= limit:
                self._locked_until[full] = now + lock_seconds
                events.clear()
                return True
            return False

    def clear_failures(self, bucket: str, key: str) -> None:
        full = f"{bucket}|{key}"
        with self._lock:
            self._hits.pop(full, None)
            self._locked_until.pop(full, None)


@lru_cache
def get_limiter() -> RateLimiter:
    return RateLimiter()


# Limits from SEC-06.
LOGIN_FAILURES = 5
LOGIN_WINDOW = 15 * 60
LOGIN_LOCKOUT = 15 * 60
REGISTER_PER_HOUR = 5
FORGOT_PER_HOUR = 3
RESEND_PER_MINUTE = 1
GENERAL_PER_MINUTE = 120
