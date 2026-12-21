import json
import threading
import urllib.error

import pytest
import redis

from app.discovery.base import ConnectorError
from app.discovery.http import UrllibJsonClient
from app.discovery.rate_limit import RedisSlidingWindowLimiter


class FakeResponse:
    def __init__(self, payload: dict):
        self._payload = payload

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def read(self) -> bytes:
        return json.dumps(self._payload).encode("utf-8")


def test_http_client_retries_429_with_bounded_retry_after():
    calls = {"count": 0}

    def opener(request, timeout):
        calls["count"] += 1
        if calls["count"] == 1:
            raise urllib.error.HTTPError(
                request.full_url,
                429,
                "Too Many Requests",
                {"Retry-After": "1"},
                None,
            )
        return FakeResponse({"ok": True})

    client = UrllibJsonClient(
        max_retries=1,
        max_retry_delay_seconds=0,
        opener=opener,
    )
    assert client.get_json(
        "https://api.example.test/records",
        headers={"Accept": "application/json"},
        timeout=1,
    ) == {"ok": True}
    assert calls["count"] == 2


def test_http_client_posts_json_body_with_post_method():
    seen: dict[str, object] = {}

    def opener(request, timeout):
        seen["method"] = request.get_method()
        seen["body"] = request.data
        seen["content_type"] = request.get_header("Content-type")
        return FakeResponse({"ok": True})

    client = UrllibJsonClient(opener=opener)
    result = client.post_json(
        "https://api.example.test/people",
        headers={"Accept": "application/json"},
        timeout=1,
        body={"query": {"job_title": "VP Sales"}},
    )

    assert result == {"ok": True}
    assert seen["method"] == "POST"
    assert json.loads(seen["body"].decode("utf-8")) == {
        "query": {"job_title": "VP Sales"}
    }
    assert seen["content_type"] == "application/json"


def test_http_client_does_not_retry_forever_on_5xx():
    calls = {"count": 0}

    def opener(request, timeout):
        calls["count"] += 1
        raise urllib.error.HTTPError(
            request.full_url,
            503,
            "Unavailable",
            {"Retry-After": "1"},
            None,
        )

    client = UrllibJsonClient(
        max_retries=1,
        max_retry_delay_seconds=0,
        opener=opener,
    )
    with pytest.raises(ConnectorError) as exc:
        client.get_json(
            "https://api.example.test/records",
            headers={"Accept": "application/json"},
            timeout=1,
        )
    assert exc.value.code == "provider_unavailable"
    assert calls["count"] == 2


@pytest.mark.parametrize(
    ("http_status", "expected_code"),
    [
        (401, "provider_authentication_error"),
        (403, "provider_permission_error"),
    ],
)
def test_http_client_does_not_retry_auth_or_permission_errors(
    http_status,
    expected_code,
):
    calls = {"count": 0}

    def opener(request, timeout):
        calls["count"] += 1
        raise urllib.error.HTTPError(
            request.full_url,
            http_status,
            "Rejected",
            {},
            None,
        )

    client = UrllibJsonClient(
        max_retries=2,
        max_retry_delay_seconds=0,
        opener=opener,
    )
    with pytest.raises(ConnectorError) as exc:
        client.get_json(
            "https://api.example.test/records",
            headers={"Accept": "application/json"},
            timeout=1,
        )
    assert exc.value.code == expected_code
    assert calls["count"] == 1


def test_http_client_retries_timeout_then_succeeds():
    calls = {"count": 0}

    def opener(request, timeout):
        calls["count"] += 1
        if calls["count"] == 1:
            raise urllib.error.URLError("timed out")
        return FakeResponse({"ok": True})

    client = UrllibJsonClient(
        max_retries=1,
        max_retry_delay_seconds=0,
        opener=opener,
    )
    assert client.get_json(
        "https://api.example.test/records",
        headers={"Accept": "application/json"},
        timeout=1,
    ) == {"ok": True}
    assert calls["count"] == 2


def test_http_client_rejects_malformed_json_response():
    class MalformedResponse:
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def read(self) -> bytes:
            return b"not-json"

    client = UrllibJsonClient(
        max_retries=0,
        opener=lambda request, timeout: MalformedResponse(),
    )
    with pytest.raises(ConnectorError) as exc:
        client.get_json(
            "https://api.example.test/records",
            headers={"Accept": "application/json"},
            timeout=1,
        )
    assert exc.value.code == "invalid_response"


class SharedFakeRedis:
    """Minimal atomic ZSET implementation for cross-worker limiter tests."""

    def __init__(self):
        self._events: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def eval(self, script, numkeys, key, now, window, limit, member):
        with self._lock:
            events = [
                value
                for value in self._events.get(key, [])
                if value > now - window
            ]
            if len(events) >= limit:
                self._events[key] = events
                return 0
            events.append(now)
            self._events[key] = events
            return 1


def test_shared_redis_limiter_blocks_across_workers():
    client = SharedFakeRedis()
    worker_one = RedisSlidingWindowLimiter(
        client=client,
        key="rate:gleif",
        limit=1,
        window_seconds=60,
    )
    worker_two = RedisSlidingWindowLimiter(
        client=client,
        key="rate:gleif",
        limit=1,
        window_seconds=60,
    )
    worker_one.check()
    with pytest.raises(ConnectorError) as exc:
        worker_two.check()
    assert exc.value.code == "rate_limited"


class FailingRedis:
    def eval(self, *args, **kwargs):
        raise redis.RedisError("redis unavailable")


def test_shared_redis_limiter_fails_closed_when_redis_is_unavailable():
    limiter = RedisSlidingWindowLimiter(
        client=FailingRedis(),
        key="rate:gleif",
        limit=60,
        window_seconds=60,
    )
    with pytest.raises(ConnectorError) as exc:
        limiter.check()
    assert exc.value.code == "rate_limiter_unavailable"
