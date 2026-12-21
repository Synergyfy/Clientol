import base64
import binascii
import json
import secrets
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

_VERSION = 1
_NONCE_BYTES = 12


class CredentialEncryptionError(Exception):
    """Credential encryption is unavailable or the payload is invalid."""


def _decode_key(raw: str) -> bytes:
    cleaned = raw.strip()
    if not cleaned:
        raise CredentialEncryptionError(
            "Credential encryption key is not configured."
        )
    try:
        padding = "=" * (-len(cleaned) % 4)
        key = base64.urlsafe_b64decode((cleaned + padding).encode("ascii"))
    except (binascii.Error, ValueError, UnicodeEncodeError) as exc:
        raise CredentialEncryptionError(
            "Credential encryption key is invalid."
        ) from exc
    if len(key) != 32:
        raise CredentialEncryptionError(
            "Credential encryption key must decode to exactly 32 bytes."
        )
    return key


class CredentialCipher:
    """AES-256-GCM envelope for workspace SMTP credentials.

    The key lives only in application configuration. The database stores a
    versioned, nonce-bearing ciphertext envelope and never the plaintext secret.
    """

    def __init__(self, *, key: bytes, key_id: str) -> None:
        if len(key) != 32:
            raise CredentialEncryptionError(
                "Credential encryption key must be 32 bytes."
            )
        if not key_id:
            raise CredentialEncryptionError("Credential key id is required.")
        self._cipher = AESGCM(key)
        self._key_id = key_id

    @classmethod
    def from_settings(cls, settings: Any) -> "CredentialCipher":
        key_value = getattr(settings, "email_credential_encryption_key", None)
        if key_value is None:
            raise CredentialEncryptionError(
                "EMAIL_CREDENTIAL_ENCRYPTION_KEY is not configured."
            )
        raw = (
            key_value.get_secret_value()
            if hasattr(key_value, "get_secret_value")
            else str(key_value)
        )
        key = _decode_key(raw)
        key_id = str(getattr(settings, "email_credential_key_id", "v1") or "v1")
        return cls(key=key, key_id=key_id)

    @property
    def key_id(self) -> str:
        return self._key_id

    def _aad(self) -> bytes:
        return (
            f"clientol:smtp-credential:v{_VERSION}:{self._key_id}"
        ).encode("utf-8")

    def encrypt(self, plaintext: str) -> str:
        if not plaintext:
            raise CredentialEncryptionError("Credential value is empty.")
        nonce = secrets.token_bytes(_NONCE_BYTES)
        ciphertext = self._cipher.encrypt(
            nonce,
            plaintext.encode("utf-8"),
            self._aad(),
        )
        envelope = {
            "v": _VERSION,
            "kid": self._key_id,
            "n": base64.b64encode(nonce).decode("ascii"),
            "c": base64.b64encode(ciphertext).decode("ascii"),
        }
        return base64.urlsafe_b64encode(
            json.dumps(envelope, separators=(",", ":"), sort_keys=True).encode(
                "utf-8"
            )
        ).decode("ascii")

    def decrypt(self, payload: str) -> str:
        try:
            raw = base64.urlsafe_b64decode(payload.encode("ascii"))
            envelope = json.loads(raw.decode("utf-8"))
            if envelope.get("v") != _VERSION:
                raise ValueError("version")
            if envelope.get("kid") != self._key_id:
                raise ValueError("key id")
            nonce = base64.b64decode(envelope["n"])
            ciphertext = base64.b64decode(envelope["c"])
            if len(nonce) != _NONCE_BYTES or not ciphertext:
                raise ValueError("envelope")
            plaintext = self._cipher.decrypt(nonce, ciphertext, self._aad())
            return plaintext.decode("utf-8")
        except (
            InvalidTag,
            binascii.Error,
            KeyError,
            TypeError,
            ValueError,
            UnicodeDecodeError,
            json.JSONDecodeError,
        ) as exc:
            raise CredentialEncryptionError(
                "The stored credential could not be decrypted."
            ) from exc
