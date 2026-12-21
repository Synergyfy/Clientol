import json
import socket
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Callable, Protocol

from app.discovery.base import ConnectorError


class JsonHttpClient(Protocol):
    def get_json(
        self,
        url: str,
        *,
        headers: dict[str, str],
        timeout: float,
    ) -> dict[str, Any]:
        ...


class JsonHttpPostClient(Protocol):
    def post_json(
        self,
        url: str,
        *,
        headers: dict[str, str],
        timeout: float,
        body: dict[str, Any],
    ) -> dict[str, Any]:
        ...


Opener = Callable[[urllib.request.Request, float], Any]


class UrllibJsonClient:
    """Small bounded HTTP client for approved JSON sources.

    The connector layer deliberately uses the standard library so approved
    sources do not add a runtime dependency. Source credentials, if a future
    connector needs them, must be supplied by server-side settings only.
    """

    def __init__(
        self,
        *,
        max_retries: int = 2,
        max_retry_delay_seconds: float = 2.0,
        opener: Opener | None = None,
    ) -> None:
        self._max_retries = max(0, max_retries)
        self._max_retry_delay = max(0.0, max_retry_delay_seconds)
        self._opener = opener or urllib.request.urlopen

    def get_json(
        self,
        url: str,
        *,
        headers: dict[str, str],
        timeout: float,
    ) -> dict[str, Any]:
        return self._request_json(
            "GET",
            url,
            headers=headers,
            timeout=timeout,
            body=None,
        )

    def post_json(
        self,
        url: str,
        *,
        headers: dict[str, str],
        timeout: float,
        body: dict[str, Any],
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            url,
            headers=headers,
            timeout=timeout,
            body=body,
        )

    def _request_json(
        self,
        method: str,
        url: str,
        *,
        headers: dict[str, str],
        timeout: float,
        body: dict[str, Any] | None,
    ) -> dict[str, Any]:
        request_headers = dict(headers)
        data: bytes | None = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            if not any(
                name.lower() == "content-type" for name in request_headers
            ):
                request_headers["Content-Type"] = "application/json"

        last_error: Exception | None = None
        for attempt in range(self._max_retries + 1):
            request = urllib.request.Request(
                url,
                data=data,
                headers=request_headers,
                method=method,
            )
            try:
                with self._opener(request, timeout) as response:
                    raw = response.read()
            except urllib.error.HTTPError as exc:
                last_error = exc
                retryable = exc.code == 429 or exc.code >= 500
                if retryable and attempt < self._max_retries:
                    delay = self._retry_delay(exc)
                    if delay > 0:
                        time.sleep(delay)
                    continue
                raise self._http_error(exc) from exc
            except (urllib.error.URLError, socket.timeout, TimeoutError) as exc:
                last_error = exc
                if attempt < self._max_retries:
                    delay = self._transient_delay(attempt)
                    if delay > 0:
                        time.sleep(delay)
                    continue
                code = (
                    "timeout"
                    if isinstance(exc, (socket.timeout, TimeoutError))
                    else "network_error"
                )
                raise ConnectorError(
                    code,
                    (
                        "The provider timed out. Try again shortly."
                        if code == "timeout"
                        else "The provider could not be reached. Try again shortly."
                    ),
                    retryable=True,
                ) from exc

            try:
                payload = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ConnectorError(
                    "invalid_response",
                    "The source returned an unreadable response.",
                    retryable=False,
                ) from exc
            if not isinstance(payload, dict):
                raise ConnectorError(
                    "invalid_response",
                    "The source returned an unexpected response shape.",
                    retryable=False,
                )
            return payload

        # Exhausted bounded retries.
        if isinstance(last_error, urllib.error.HTTPError):
            raise self._http_error(last_error) from last_error
        code = (
            "timeout"
            if isinstance(last_error, (socket.timeout, TimeoutError))
            else "network_error"
        )
        raise ConnectorError(
            code,
            "The provider is temporarily unavailable. Try again shortly.",
            retryable=True,
        ) from last_error

    def _http_error(self, exc: urllib.error.HTTPError) -> ConnectorError:
        if exc.code == 401:
            return ConnectorError(
                "provider_authentication_error",
                "The provider rejected the configured credentials. Check the "
                "server-side provider configuration.",
                retryable=False,
            )
        if exc.code == 403:
            return ConnectorError(
                "provider_permission_error",
                "The provider rejected the configured access. Check the "
                "provider account permissions.",
                retryable=False,
            )
        if exc.code in {400, 404, 405, 415, 422}:
            return ConnectorError(
                "provider_request_rejected",
                "The provider could not complete the search request.",
                retryable=False,
            )
        if exc.code == 429:
            return ConnectorError(
                "rate_limited",
                "The provider rate limit was reached. Try again shortly.",
                retryable=True,
            )
        if exc.code >= 500:
            return ConnectorError(
                "provider_unavailable",
                "The provider is temporarily unavailable. Try again shortly.",
                retryable=True,
            )
        return ConnectorError(
            "provider_response_error",
            "The provider returned an unexpected response.",
            retryable=False,
        )

    def _transient_delay(self, attempt: int) -> float:
        return min(0.5 * (2**attempt), self._max_retry_delay)

    def _retry_delay(self, exc: urllib.error.HTTPError) -> float:
        raw = exc.headers.get("Retry-After") if exc.headers else None
        delay = 0.0
        if raw:
            raw = raw.strip()
            try:
                delay = float(raw)
            except ValueError:
                try:
                    retry_at = parsedate_to_datetime(raw)
                    if retry_at.tzinfo is None:
                        retry_at = retry_at.replace(tzinfo=timezone.utc)
                    delay = (retry_at - datetime.now(timezone.utc)).total_seconds()
                except (TypeError, ValueError, OverflowError):
                    delay = 0.0
        if delay <= 0:
            delay = min(0.5 * (2 ** max(0, self._max_retries - 1)), 2.0)
        return min(delay, self._max_retry_delay)
