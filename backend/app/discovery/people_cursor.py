import base64
import hashlib
import hmac
import json
import time
from dataclasses import asdict, dataclass

from app.discovery.base import ConnectorError
from app.discovery.people_base import PeopleDiscoveryQuery

_CURSOR_VERSION = 2


@dataclass(frozen=True)
class PeopleCursorContext:
    provider_key: str
    workspace_id: str
    organisation_id: str
    query_fingerprint: str


def query_fingerprint(query: PeopleDiscoveryQuery) -> str:
    payload = asdict(query)
    for key in ("page", "page_size", "cursor"):
        payload.pop(key, None)
    encoded = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def encode_people_cursor(
    *,
    secret: str,
    context: PeopleCursorContext,
    provider_cursor: str,
    ttl_seconds: int,
    now: float | None = None,
) -> str:
    issued_at = time.time() if now is None else now
    payload = {
        "v": _CURSOR_VERSION,
        "p": context.provider_key,
        "w": context.workspace_id,
        "o": context.organisation_id,
        "q": context.query_fingerprint,
        "c": provider_cursor,
        "e": int(issued_at) + max(60, ttl_seconds),
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signature = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).digest()
    signed = len(raw).to_bytes(4, "big") + raw + signature
    return base64.urlsafe_b64encode(signed).decode("ascii").rstrip("=")


def decode_people_cursor(
    *,
    secret: str,
    token: str,
    now: float | None = None,
) -> tuple[PeopleCursorContext, str]:
    try:
        padding = "=" * (-len(token) % 4)
        decoded = base64.urlsafe_b64decode((token + padding).encode("ascii"))
        if len(decoded) < 5:
            raise ValueError("length")
        raw_length = int.from_bytes(decoded[:4], "big")
        raw = decoded[4 : 4 + raw_length]
        signature = decoded[4 + raw_length :]
        if raw_length <= 0 or not raw or not signature:
            raise ValueError("length")
        expected = hmac.new(
            secret.encode("utf-8"), raw, hashlib.sha256
        ).digest()
        if not hmac.compare_digest(signature, expected):
            raise ValueError("signature")
        payload = json.loads(raw.decode("utf-8"))
        if payload.get("v") != _CURSOR_VERSION:
            raise ValueError("version")
        expires_at = payload.get("e")
        if not isinstance(expires_at, (int, float)):
            raise ValueError("expiry")
        if (time.time() if now is None else now) >= float(expires_at):
            raise ValueError("expired")
        provider_cursor = payload.get("c")
        if not isinstance(provider_cursor, str) or not provider_cursor:
            raise ValueError("cursor")
        context = PeopleCursorContext(
            provider_key=str(payload["p"]),
            workspace_id=str(payload["w"]),
            organisation_id=str(payload["o"]),
            query_fingerprint=str(payload["q"]),
        )
    except (KeyError, TypeError, ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ConnectorError(
            "invalid_cursor",
            "The pagination cursor is invalid or expired. Start a new search.",
        ) from exc
    return context, provider_cursor
