from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr, ValidationError, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_ENV_FILES = (
    str(_BACKEND_DIR.parent / ".env"),
    str(_BACKEND_DIR / ".env"),
)

LogFormat = Literal["json", "text"]
AppEnvironment = Literal["development", "test", "staging", "production"]


class Settings(BaseSettings):
    """Typed application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=_ENV_FILES,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
        env_ignore_empty=True,
    )

    # Application
    app_name: str = "Clientol"
    app_version: str = "0.1.0"
    app_env: AppEnvironment = "development"
    app_debug: bool = False
    app_base_url: str = "http://localhost:8000"
    frontend_url: str = "http://localhost:3000"
    api_v1_prefix: str = "/api/v1"
    openapi_docs_enabled: bool | None = None

    # Browser origins allowed to call the API directly. Comma-separated.
    cors_allowed_origins: str = "http://localhost:3000"

    # Clerk identity provider. In development these may be blank, in which
    # case protected endpoints fail closed. Production requires all three
    # issuer, JWKS and authorized-party values.
    clerk_issuer: str = ""
    clerk_jwks_url: str = ""
    clerk_authorized_parties: str = ""
    clerk_audience: str = ""
    clerk_jwks_cache_seconds: float = 300
    clerk_jwks_timeout_seconds: float = 5.0

    # Infrastructure (required; secrets are never logged)
    database_url: SecretStr
    redis_url: SecretStr
    celery_broker_url: SecretStr
    celery_result_backend: SecretStr

    # Logging
    log_level: str = "INFO"
    log_format: LogFormat = "json"

    @field_validator("log_level")
    @classmethod
    def validate_log_level(cls, value: str) -> str:
        allowed = {"CRITICAL", "ERROR", "WARNING", "INFO", "DEBUG"}
        normalized = value.strip().upper()
        if normalized not in allowed:
            raise ValueError(f"LOG_LEVEL must be one of {', '.join(sorted(allowed))}")
        return normalized

    @field_validator("api_v1_prefix")
    @classmethod
    def validate_api_prefix(cls, value: str) -> str:
        prefix = value.strip()
        if not prefix.startswith("/") or prefix.endswith("/"):
            raise ValueError("API_V1_PREFIX must start with '/' and must not end with '/'")
        return prefix

    @field_validator("clerk_issuer")
    @classmethod
    def normalize_clerk_issuer(cls, value: str) -> str:
        issuer = value.strip().rstrip("/")
        if issuer and not issuer.startswith(("https://", "http://")):
            raise ValueError("CLERK_ISSUER must be an http(s) URL")
        return issuer

    @field_validator("clerk_jwks_url")
    @classmethod
    def validate_clerk_jwks_url(cls, value: str) -> str:
        jwks_url = value.strip()
        if jwks_url and not jwks_url.startswith(("https://", "http://")):
            raise ValueError("CLERK_JWKS_URL must be an http(s) URL")
        return jwks_url

    @field_validator("clerk_jwks_cache_seconds")
    @classmethod
    def validate_clerk_cache_seconds(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("CLERK_JWKS_CACHE_SECONDS must be positive")
        return value

    @field_validator("clerk_jwks_timeout_seconds")
    @classmethod
    def validate_clerk_timeout_seconds(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("CLERK_JWKS_TIMEOUT_SECONDS must be positive")
        return value

    @model_validator(mode="after")
    def validate_clerk_configuration(self) -> "Settings":
        has_issuer = bool(self.clerk_issuer)
        has_jwks = bool(self.clerk_jwks_url)
        if has_issuer != has_jwks:
            raise ValueError(
                "CLERK_ISSUER and CLERK_JWKS_URL must be configured together"
            )

        if self.app_env == "production":
            missing = [
                name
                for name, value in (
                    ("CLERK_ISSUER", self.clerk_issuer),
                    ("CLERK_JWKS_URL", self.clerk_jwks_url),
                    ("CLERK_AUTHORIZED_PARTIES", self.clerk_authorized_parties),
                )
                if not value.strip()
            ]
            if missing:
                raise ValueError(
                    "Production requires Clerk configuration: "
                    + ", ".join(missing)
                )

        return self

    @field_validator("database_url", mode="before")
    @classmethod
    def validate_database_url(cls, value: object) -> object:
        raw = value.get_secret_value() if isinstance(value, SecretStr) else value
        if not isinstance(raw, str) or not raw.strip():
            raise ValueError("DATABASE_URL is required")
        if not raw.startswith("postgresql+psycopg://"):
            raise ValueError(
                "DATABASE_URL must use the postgresql+psycopg:// scheme"
            )
        return raw.strip()

    @field_validator(
        "redis_url", "celery_broker_url", "celery_result_backend", mode="before"
    )
    @classmethod
    def validate_redis_urls(cls, value: object) -> object:
        raw = value.get_secret_value() if isinstance(value, SecretStr) else value
        if not isinstance(raw, str) or not raw.strip():
            raise ValueError("Redis URL is required")
        if not raw.startswith(("redis://", "rediss://")):
            raise ValueError("Redis URLs must use the redis:// or rediss:// scheme")
        return raw.strip()

    @property
    def sqlalchemy_database_url(self) -> str:
        return self.database_url.get_secret_value()

    @property
    def redis_dsn(self) -> str:
        return self.redis_url.get_secret_value()

    @property
    def celery_broker_dsn(self) -> str:
        return self.celery_broker_url.get_secret_value()

    @property
    def celery_backend_dsn(self) -> str:
        return self.celery_result_backend.get_secret_value()

    @property
    def cors_origins(self) -> list[str]:
        return [
            origin.strip().rstrip("/")
            for origin in self.cors_allowed_origins.split(",")
            if origin.strip()
        ]

    @property
    def clerk_enabled(self) -> bool:
        return bool(self.clerk_issuer and self.clerk_jwks_url)

    @property
    def clerk_authorized_party_list(self) -> list[str]:
        configured = [
            party.strip().rstrip("/")
            for party in self.clerk_authorized_parties.split(",")
            if party.strip()
        ]
        if configured:
            return configured
        # Development-only fallback. Production validation requires an
        # explicit CLERK_AUTHORIZED_PARTIES value.
        return [self.frontend_url.strip().rstrip("/")] if self.frontend_url else []

    @property
    def clerk_audience_value(self) -> str | None:
        return self.clerk_audience.strip() or None

    @property
    def docs_enabled(self) -> bool:
        if self.openapi_docs_enabled is not None:
            return self.openapi_docs_enabled
        return self.app_env != "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return validated settings or fail with an actionable startup error."""

    try:
        return Settings()
    except ValidationError as exc:
        problems: list[str] = []
        for error in exc.errors():
            location = ".".join(str(part) for part in error.get("loc", ())) or "env"
            message = str(error.get("msg", "invalid value"))
            problems.append(f"{location}: {message}")
        detail = "; ".join(problems)
        raise RuntimeError(
            "Backend configuration is invalid. "
            f"{detail}. Copy .env.example to .env and set the required values."
        ) from exc
