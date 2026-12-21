"""Pure normalisation helpers for prospect intelligence records.

These functions never query the database and never merge records. They produce
stable comparison keys used by duplicate detection and by database indexes.
"""

import re
import unicodedata
from urllib.parse import urlsplit, urlunsplit

_LEGAL_SUFFIXES = {
    "ag",
    "bv",
    "co",
    "company",
    "corp",
    "corporation",
    "gmbh",
    "inc",
    "incorporated",
    "limited",
    "llc",
    "llp",
    "ltd",
    "nv",
    "plc",
    "pte",
    "pty",
    "sa",
    "sarl",
    "sas",
    "srl",
}
_PUNCTUATION_RE = re.compile(r"[^a-z0-9\s]")
_WHITESPACE_RE = re.compile(r"\s+")
_LEI_RE = re.compile(r"^[A-Z0-9]{20}$")
_JURISDICTION_RE = re.compile(r"^[A-Z]{2}(?:-[A-Z0-9]{1,3})?$")


def _ascii_lower(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    ascii_value = decomposed.encode("ascii", "ignore").decode("ascii")
    return ascii_value.lower().strip()


def normalize_organisation_name(name: str) -> str:
    """Return a comparison key for an organisation name.

    Only legal suffixes and punctuation are removed. Similar names are *not*
    treated as the same organisation by this function; callers must combine it
    with other evidence before flagging a duplicate.
    """

    normalised = _PUNCTUATION_RE.sub(" ", _ascii_lower(name))
    words = [word for word in _WHITESPACE_RE.split(normalised) if word]
    while words and words[-1] in _LEGAL_SUFFIXES:
        words.pop()
    if len(words) > 1 and words[0] == "the":
        words = words[1:]
    return " ".join(words)


def normalize_person_name(value: str) -> str:
    normalised = _PUNCTUATION_RE.sub(" ", _ascii_lower(value))
    return " ".join(word for word in _WHITESPACE_RE.split(normalised) if word)


def normalize_domain(value: str | None) -> str | None:
    """Normalise a website URL or bare domain into a comparison domain.

    Returns ``None`` when no usable domain is present. A domain is intentionally
    not treated as a unique organisation identity key.
    """

    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    if "://" not in raw:
        raw = f"https://{raw}"
    parsed = urlsplit(raw)
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host:
        return None
    if host.startswith("www."):
        host = host[4:]
    try:
        host = host.encode("idna").decode("ascii")
    except UnicodeError:
        return None
    if "." not in host:
        return None
    return host


def normalize_http_url(value: str | None) -> str | None:
    """Normalise a public http(s) URL for storage and comparison."""

    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    if "://" not in raw:
        raw = f"https://{raw}"
    parsed = urlsplit(raw)
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"}:
        raise ValueError("URL must use http or https")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or parsed.username or parsed.password:
        raise ValueError("A valid public URL is required")
    if "." not in host:
        raise ValueError("A valid public URL is required")
    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("A valid public URL is required") from exc
    netloc = host
    if port and not (
        (scheme == "http" and port == 80) or (scheme == "https" and port == 443)
    ):
        netloc = f"{host}:{port}"
    path = parsed.path.rstrip("/")
    return urlunsplit((scheme, netloc, path, parsed.query, ""))


def normalize_country_code(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip().upper()
    if not cleaned:
        return None
    if len(cleaned) != 2 or not cleaned.isalpha():
        raise ValueError("Country must be an ISO 3166-1 alpha-2 code")
    return cleaned


def normalize_currency(value: str | None, *, default: str = "USD") -> str:
    cleaned = (value or default).strip().upper()
    if len(cleaned) != 3 or not cleaned.isalpha():
        raise ValueError("Currency must be a three-letter ISO 4217 code")
    return cleaned


def normalize_lei(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip().upper()
    if not cleaned:
        return None
    if not _LEI_RE.fullmatch(cleaned):
        raise ValueError("LEI must be 20 uppercase letters or digits")
    return cleaned


def normalize_jurisdiction(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip().upper()
    if not cleaned:
        return None
    if not _JURISDICTION_RE.fullmatch(cleaned):
        raise ValueError(
            "Jurisdiction must be an ISO 3166-2 style code such as GB or US-CA"
        )
    return cleaned


def clean_string_list(
    values: list[str],
    *,
    field: str,
    max_items: int,
    max_length: int,
) -> list[str]:
    cleaned: list[str] = []
    for raw in values:
        if not isinstance(raw, str):
            raise ValueError(f"{field} entries must be strings")
        value = raw.strip()
        if not value:
            continue
        if len(value) > max_length:
            raise ValueError(f"{field} entries must be at most {max_length} characters")
        if value not in cleaned:
            cleaned.append(value)
    if len(cleaned) > max_items:
        raise ValueError(f"{field} may contain at most {max_items} entries")
    return cleaned
