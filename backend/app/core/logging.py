import json
import logging
import sys
from contextvars import ContextVar, Token
from datetime import datetime, timezone
from typing import Any

_request_id: ContextVar[str] = ContextVar("request_id", default="-")
_configured = False
_service_context: dict[str, str] = {
    "service": "clientol-api",
    "environment": "unknown",
    "version": "unknown",
}

_ALLOWED_EXTRA_KEYS = {
    "duration_ms",
    "error_type",
    "event",
    "method",
    "path",
    "status_code",
}


def get_request_id() -> str:
    return _request_id.get()


def set_request_id(value: str) -> Token[str]:
    return _request_id.set(value)


def reset_request_id(token: Token[str]) -> None:
    _request_id.reset(token)


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = getattr(record, "request_id", get_request_id())
        return True


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": getattr(record, "request_id", get_request_id()),
            **_service_context,
        }

        for key in _ALLOWED_EXTRA_KEYS:
            if hasattr(record, key):
                payload[key] = getattr(record, key)

        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)

        return json.dumps(payload, default=str, ensure_ascii=False)


class TextFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        record.request_id = getattr(record, "request_id", get_request_id())
        return super().format(record)


def configure_logging(
    *,
    level: str,
    log_format: str,
    environment: str,
    version: str,
) -> None:
    """Configure structured application logging once per process."""

    global _configured
    if _configured:
        return

    _service_context["environment"] = environment
    _service_context["version"] = version

    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(RequestIdFilter())

    if log_format == "text":
        handler.setFormatter(
            TextFormatter(
                "%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s"
            )
        )
    else:
        handler.setFormatter(JsonFormatter())

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level.upper())

    # Access logs are emitted by RequestContextMiddleware in structured form.
    logging.getLogger("uvicorn.access").disabled = True
    logging.captureWarnings(True)

    _configured = True
