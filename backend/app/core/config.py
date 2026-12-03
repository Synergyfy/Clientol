from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr, ValidationError, field_validator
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
