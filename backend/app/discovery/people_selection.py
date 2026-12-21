import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Any

from app.discovery.base import ConnectorError
from app.discovery.people_base import NormalisedPerson

_SELECTION_VERSION = 2


@dataclass(frozen=True)
class PeopleSelectionContext:
    provider_key: str
    workspace_id: str
    organisation_id: str
    source_id: str
    query_fingerprint: str
    search_id: str


@dataclass(frozen=True)
class DecodedPeopleSelection:
    context: PeopleSelectionContext
    person: dict[str, Any]


def person_to_payload(person: NormalisedPerson) -> dict[str, Any]:
    """Serialize a normalized result for inclusion in a signed selection token.

    The payload contains only the fields already returned to the browser after
    source-field gating. It is signed so the save endpoint can distinguish a
    genuine search result from browser-supplied provider data.
    """

    return {
        "source_record_id": person.source_record_id,
        "full_name": person.full_name,
        "first_name": person.first_name,
        "last_name": person.last_name,
        "job_title": person.job_title,
        "department": person.department,
        "seniority": person.seniority,
        "employment_status": person.employment_status,
        "provider_company_id": person.provider_company_id,
        "provider_company_name": person.provider_company_name,
        "company_domain": person.company_domain,
        "company_lei": person.company_lei,
        "company_match_confidence": person.company_match_confidence,
        "company_match_category": person.company_match_category,
        "company_match_note": person.company_match_note,
        "email": person.email,
        "provider_email_quality": person.provider_email_quality,
        "email_verification_status": person.email_verification_status,
        "phone": person.phone,
        "profile_url": person.profile_url,
        "country": person.country,
        "region": person.region,
        "city": person.city,
        "source_url": person.source_url,
        "source_updated_at": (
            person.source_updated_at.isoformat()
            if person.source_updated_at is not None
            else None
        ),
        "retrieved_at": person.retrieved_at.isoformat(),
        "confidence": person.confidence,
        "attribution": person.attribution,
    }


def encode_people_selection(
    *,
    secret: str,
    context: PeopleSelectionContext,
    person: dict[str, Any],
    ttl_seconds: int,
    now: float | None = None,
) -> str:
    issued_at = time.time() if now is None else now
    payload = {
        "v": _SELECTION_VERSION,
        "pp": context.provider_key,
        "w": context.workspace_id,
        "o": context.organisation_id,
        "s": context.source_id,
        "q": context.query_fingerprint,
        "sid": context.search_id,
        "e": int(issued_at) + max(60, ttl_seconds),
        "p": person,
    }
    raw = json.dumps(
        payload,
        default=str,
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    signature = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).digest()
    signed = len(raw).to_bytes(4, "big") + raw + signature
    return base64.urlsafe_b64encode(signed).decode("ascii").rstrip("=")


def decode_people_selection(
    *,
    secret: str,
    token: str,
    now: float | None = None,
) -> DecodedPeopleSelection:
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
        if payload.get("v") != _SELECTION_VERSION:
            raise ValueError("version")
        expires_at = payload.get("e")
        if not isinstance(expires_at, (int, float)):
            raise ValueError("expiry")
        if (time.time() if now is None else now) >= float(expires_at):
            raise ValueError("expired")
        person = payload.get("p")
        if not isinstance(person, dict):
            raise ValueError("person")
        context = PeopleSelectionContext(
            provider_key=str(payload["pp"]),
            workspace_id=str(payload["w"]),
            organisation_id=str(payload["o"]),
            source_id=str(payload["s"]),
            query_fingerprint=str(payload["q"]),
            search_id=str(payload["sid"]),
        )
    except (
        KeyError,
        TypeError,
        ValueError,
        UnicodeDecodeError,
        json.JSONDecodeError,
    ) as exc:
        raise ConnectorError(
            "invalid_selection",
            "This selected person is invalid or has expired. Run the search again.",
        ) from exc
    return DecodedPeopleSelection(context=context, person=person)


def encode_people_search_token(
    *,
    secret: str,
    context: PeopleSelectionContext,
    ttl_seconds: int,
    now: float | None = None,
) -> str:
    issued_at = time.time() if now is None else now
    payload = {
        "v": _SELECTION_VERSION,
        "pp": context.provider_key,
        "w": context.workspace_id,
        "o": context.organisation_id,
        "s": context.source_id,
        "q": context.query_fingerprint,
        "sid": context.search_id,
        "e": int(issued_at) + max(60, ttl_seconds),
    }
    raw = json.dumps(
        payload,
        default=str,
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    signature = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).digest()
    signed = len(raw).to_bytes(4, "big") + raw + signature
    return base64.urlsafe_b64encode(signed).decode("ascii").rstrip("=")


def decode_people_search_token(
    *,
    secret: str,
    token: str,
    now: float | None = None,
) -> PeopleSelectionContext:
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
        if payload.get("v") != _SELECTION_VERSION:
            raise ValueError("version")
        expires_at = payload.get("e")
        if not isinstance(expires_at, (int, float)):
            raise ValueError("expiry")
        if (time.time() if now is None else now) >= float(expires_at):
            raise ValueError("expired")
        context = PeopleSelectionContext(
            provider_key=str(payload["pp"]),
            workspace_id=str(payload["w"]),
            organisation_id=str(payload["o"]),
            source_id=str(payload["s"]),
            query_fingerprint=str(payload["q"]),
            search_id=str(payload["sid"]),
        )
    except (
        KeyError,
        TypeError,
        ValueError,
        UnicodeDecodeError,
        json.JSONDecodeError,
    ) as exc:
        raise ConnectorError(
            "search_expired",
            "This search has expired. Rerun the search and review the "
            "results again.",
        ) from exc
    return context
