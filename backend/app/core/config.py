import base64
import binascii
import re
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

    # Server-side Platform Admin authorisation for internal Admin APIs. Comma-
    # separated verified Clerk emails. Empty means Admin APIs fail closed.
    platform_admin_emails: str = ""

    # Business Data Library private import storage. Files are never served
    # publicly; only authorised Admin API requests can inspect metadata.
    business_data_storage_dir: str = ""
    business_data_upload_max_bytes: int = 50_000_000
    business_data_preview_rows: int = 10
    business_data_validation_error_limit: int = 50

    # Approved prospect-discovery connectors. GLEIF requires no key.
    gleif_api_base_url: str = "https://api.gleif.org/api/v1"
    discovery_http_timeout_seconds: float = 8.0
    discovery_user_agent: str = "Clientol/0.1 (+https://clientol.example/contact)"
    discovery_max_retries: int = 2
    discovery_max_retry_delay_seconds: float = 2.0
    discovery_rate_limit_per_minute: int = 60
    discovery_rate_limit_window_seconds: float = 60.0
    discovery_rate_limit_redis_timeout_seconds: float = 1.0

    # External people discovery. Disabled and unapproved by default.
    people_discovery_enabled: bool = False
    people_discovery_provider: str = ""
    people_discovery_api_base_url: str = ""
    people_discovery_api_key: SecretStr | None = None
    people_discovery_cursor_secret: SecretStr | None = None
    people_discovery_cursor_ttl_seconds: int = 1800
    people_discovery_selection_ttl_seconds: int = 1800
    people_discovery_http_timeout_seconds: float = 8.0
    people_discovery_max_retries: int = 2
    people_discovery_max_retry_delay_seconds: float = 2.0
    people_discovery_rate_limit_per_minute: int = 10
    people_discovery_rate_limit_window_seconds: float = 60.0
    people_discovery_rate_limit_redis_timeout_seconds: float = 1.0
    people_discovery_max_page_size: int = 50

    # SMTP sender accounts. Credentials are encrypted at rest with AES-GCM.
    email_credential_encryption_key: SecretStr | None = None
    email_credential_key_id: str = "v1"
    smtp_connection_timeout_seconds: float = 10.0
    smtp_allow_private_hosts: bool = False
    smtp_allow_plaintext: bool = False

    # IMAP inbound mailbox accounts. Credentials reuse the same AES-GCM key.
    imap_connection_timeout_seconds: float = 10.0
    imap_allow_plaintext: bool = False
    imap_max_messages_per_retrieval: int = 20
    imap_max_message_size_bytes: int = 1_000_000
    imap_max_text_chars: int = 50_000

    # Campaign delivery execution. Production requires verified sender identity.
    email_delivery_allow_unverified_senders: bool = False
    email_delivery_global_stop: bool = False
    email_delivery_batch_size: int = 20
    email_delivery_max_attempts: int = 3
    email_delivery_retry_base_seconds: int = 60
    email_delivery_retry_max_seconds: int = 3600
    email_delivery_stale_sending_seconds: int = 600
    email_delivery_max_message_bytes: int = 1_000_000

    # Finite, approval-bound follow-up sequences. Delays are measured from the
    # preceding SMTP-accepted send; values are conservative by default.
    email_followup_max_steps: int = 5
    email_followup_min_delay_seconds: int = 300
    email_followup_max_delay_seconds: int = 2_592_000

    # Deterministic acquisition workflow foundation. Execution state is durable
    # in PostgreSQL; these bounds keep retries and active work finite.
    workflow_max_steps: int = 20
    workflow_max_attempts: int = 3
    workflow_retry_base_seconds: int = 30
    workflow_retry_max_seconds: int = 3600
    workflow_stale_step_seconds: int = 600
    workflow_batch_size: int = 10
    workflow_max_active_executions: int = 10

    # Optional AI acquisition assistant provider. Empty configuration produces
    # an explicit unavailable state; no provider is assumed or simulated.
    ai_provider: str = ""
    ai_api_key: SecretStr | None = None
    ai_model: str = ""
    ai_base_url: str = "https://api.openai.com/v1"
    ai_timeout_seconds: float = 30.0
    ai_max_plan_chars: int = 20_000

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

    @field_validator("gleif_api_base_url")
    @classmethod
    def validate_gleif_base_url(cls, value: str) -> str:
        base_url = value.strip().rstrip("/")
        if not base_url.startswith(("https://", "http://")):
            raise ValueError("GLEIF_API_BASE_URL must be an http(s) URL")
        return base_url

    @field_validator("discovery_http_timeout_seconds")
    @classmethod
    def validate_discovery_timeout(cls, value: float) -> float:
        if value <= 0 or value > 30:
            raise ValueError(
                "DISCOVERY_HTTP_TIMEOUT_SECONDS must be between 0 and 30 seconds"
            )
        return value

    @field_validator("discovery_user_agent")
    @classmethod
    def validate_discovery_user_agent(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("DISCOVERY_USER_AGENT must identify the application")
        return cleaned

    @field_validator("discovery_max_retries")
    @classmethod
    def validate_discovery_retries(cls, value: int) -> int:
        if value < 0 or value > 5:
            raise ValueError("DISCOVERY_MAX_RETRIES must be between 0 and 5")
        return value

    @field_validator(
        "discovery_max_retry_delay_seconds",
        "discovery_rate_limit_window_seconds",
        "discovery_rate_limit_redis_timeout_seconds",
    )
    @classmethod
    def validate_discovery_positive_seconds(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("Discovery timing values must be positive")
        return value

    @field_validator("discovery_rate_limit_per_minute")
    @classmethod
    def validate_discovery_rate_limit(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("DISCOVERY_RATE_LIMIT_PER_MINUTE must be positive")
        return value

    @field_validator("people_discovery_api_base_url")
    @classmethod
    def validate_people_discovery_base_url(cls, value: str) -> str:
        base_url = value.strip().rstrip("/")
        if base_url and not base_url.startswith(("https://", "http://")):
            raise ValueError("PEOPLE_DISCOVERY_API_BASE_URL must be an http(s) URL")
        return base_url

    @field_validator("people_discovery_provider")
    @classmethod
    def validate_people_discovery_provider(cls, value: str) -> str:
        return value.strip()

    @field_validator("people_discovery_http_timeout_seconds")
    @classmethod
    def validate_people_discovery_timeout(cls, value: float) -> float:
        if value <= 0 or value > 30:
            raise ValueError(
                "PEOPLE_DISCOVERY_HTTP_TIMEOUT_SECONDS must be between 0 and 30 seconds"
            )
        return value

    @field_validator(
        "people_discovery_cursor_ttl_seconds",
        "people_discovery_selection_ttl_seconds",
    )
    @classmethod
    def validate_people_discovery_token_ttl(cls, value: int) -> int:
        if value < 60 or value > 86_400:
            raise ValueError(
                "People discovery token TTL values must be between 60 and 86400"
            )
        return value

    @field_validator("people_discovery_max_retries")
    @classmethod
    def validate_people_discovery_retries(cls, value: int) -> int:
        if value < 0 or value > 5:
            raise ValueError("PEOPLE_DISCOVERY_MAX_RETRIES must be between 0 and 5")
        return value

    @field_validator(
        "people_discovery_max_retry_delay_seconds",
        "people_discovery_rate_limit_window_seconds",
        "people_discovery_rate_limit_redis_timeout_seconds",
    )
    @classmethod
    def validate_people_discovery_positive_seconds(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("People discovery timing values must be positive")
        return value

    @field_validator("people_discovery_rate_limit_per_minute")
    @classmethod
    def validate_people_discovery_rate_limit(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("PEOPLE_DISCOVERY_RATE_LIMIT_PER_MINUTE must be positive")
        return value

    @field_validator("people_discovery_max_page_size")
    @classmethod
    def validate_people_discovery_page_size(cls, value: int) -> int:
        if value <= 0 or value > 200:
            raise ValueError("PEOPLE_DISCOVERY_MAX_PAGE_SIZE must be between 1 and 200")
        return value

    @field_validator("email_credential_encryption_key")
    @classmethod
    def validate_email_credential_key(
        cls, value: SecretStr | None
    ) -> SecretStr | None:
        if value is None:
            return None
        raw = value.get_secret_value().strip()
        if not raw:
            return None
        try:
            padding = "=" * (-len(raw) % 4)
            decoded = base64.urlsafe_b64decode((raw + padding).encode("ascii"))
        except (binascii.Error, ValueError, UnicodeEncodeError) as exc:
            raise ValueError(
                "EMAIL_CREDENTIAL_ENCRYPTION_KEY must be a base64url-encoded "
                "32-byte key"
            ) from exc
        if len(decoded) != 32:
            raise ValueError(
                "EMAIL_CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes"
            )
        return SecretStr(raw)

    @field_validator("email_credential_key_id")
    @classmethod
    def validate_email_credential_key_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", cleaned):
            raise ValueError(
                "EMAIL_CREDENTIAL_KEY_ID must be 1-32 letters, digits, '_' or '-'"
            )
        return cleaned

    @field_validator("smtp_connection_timeout_seconds")
    @classmethod
    def validate_smtp_timeout(cls, value: float) -> float:
        if value < 1 or value > 30:
            raise ValueError(
                "SMTP_CONNECTION_TIMEOUT_SECONDS must be between 1 and 30"
            )
        return value

    @field_validator("imap_connection_timeout_seconds")
    @classmethod
    def validate_imap_timeout(cls, value: float) -> float:
        if value < 1 or value > 30:
            raise ValueError(
                "IMAP_CONNECTION_TIMEOUT_SECONDS must be between 1 and 30"
            )
        return value

    @field_validator("imap_max_messages_per_retrieval")
    @classmethod
    def validate_imap_max_messages(cls, value: int) -> int:
        if value < 1 or value > 100:
            raise ValueError(
                "IMAP_MAX_MESSAGES_PER_RETRIEVAL must be between 1 and 100"
            )
        return value

    @field_validator("imap_max_message_size_bytes")
    @classmethod
    def validate_imap_max_size(cls, value: int) -> int:
        if value < 10_000 or value > 10_000_000:
            raise ValueError(
                "IMAP_MAX_MESSAGE_SIZE_BYTES must be between 10000 and 10000000"
            )
        return value

    @field_validator("imap_max_text_chars")
    @classmethod
    def validate_imap_max_text(cls, value: int) -> int:
        if value < 1_000 or value > 1_000_000:
            raise ValueError(
                "IMAP_MAX_TEXT_CHARS must be between 1000 and 1000000"
            )
        return value

    @field_validator("email_delivery_batch_size")
    @classmethod
    def validate_email_delivery_batch(cls, value: int) -> int:
        if value < 1 or value > 100:
            raise ValueError("EMAIL_DELIVERY_BATCH_SIZE must be between 1 and 100")
        return value

    @field_validator("email_delivery_max_attempts")
    @classmethod
    def validate_email_delivery_attempts(cls, value: int) -> int:
        if value < 1 or value > 10:
            raise ValueError("EMAIL_DELIVERY_MAX_ATTEMPTS must be between 1 and 10")
        return value

    @field_validator("email_delivery_max_message_bytes")
    @classmethod
    def validate_email_delivery_message_size(cls, value: int) -> int:
        if value < 10_000 or value > 10_000_000:
            raise ValueError(
                "EMAIL_DELIVERY_MAX_MESSAGE_BYTES must be between 10000 and 10000000"
            )
        return value

    @field_validator(
        "email_delivery_retry_base_seconds",
        "email_delivery_retry_max_seconds",
        "email_delivery_stale_sending_seconds",
    )
    @classmethod
    def validate_email_delivery_seconds(cls, value: int) -> int:
        if value < 5 or value > 86_400:
            raise ValueError(
                "Email delivery timing values must be between 5 and 86400 seconds"
            )
        return value

    @field_validator("email_followup_max_steps")
    @classmethod
    def validate_email_followup_max_steps(cls, value: int) -> int:
        if value < 1 or value > 10:
            raise ValueError("EMAIL_FOLLOWUP_MAX_STEPS must be between 1 and 10")
        return value

    @field_validator("business_data_upload_max_bytes")
    @classmethod
    def validate_business_data_upload_limit(cls, value: int) -> int:
        if value < 100_000 or value > 500_000_000:
            raise ValueError(
                "BUSINESS_DATA_UPLOAD_MAX_BYTES must be between 100000 and 500000000"
            )
        return value

    @field_validator("business_data_preview_rows")
    @classmethod
    def validate_business_data_preview_rows(cls, value: int) -> int:
        if value < 1 or value > 100:
            raise ValueError("BUSINESS_DATA_PREVIEW_ROWS must be between 1 and 100")
        return value

    @field_validator("business_data_validation_error_limit")
    @classmethod
    def validate_business_data_error_limit(cls, value: int) -> int:
        if value < 1 or value > 500:
            raise ValueError(
                "BUSINESS_DATA_VALIDATION_ERROR_LIMIT must be between 1 and 500"
            )
        return value

    @field_validator(
        "email_followup_min_delay_seconds",
        "email_followup_max_delay_seconds",
    )
    @classmethod
    def validate_email_followup_delay_bounds(cls, value: int) -> int:
        if value < 5 or value > 31_536_000:
            raise ValueError(
                "Email follow-up delay values must be between 5 and 31536000 seconds"
            )
        return value

    @field_validator(
        "workflow_max_steps",
        "workflow_batch_size",
        "workflow_max_active_executions",
    )
    @classmethod
    def validate_workflow_positive_counts(cls, value: int) -> int:
        if value < 1 or value > 100:
            raise ValueError(
                "Workflow count limits must be between 1 and 100"
            )
        return value

    @field_validator("workflow_max_attempts")
    @classmethod
    def validate_workflow_attempts(cls, value: int) -> int:
        if value < 1 or value > 10:
            raise ValueError("WORKFLOW_MAX_ATTEMPTS must be between 1 and 10")
        return value

    @field_validator(
        "workflow_retry_base_seconds",
        "workflow_retry_max_seconds",
        "workflow_stale_step_seconds",
    )
    @classmethod
    def validate_workflow_seconds(cls, value: int) -> int:
        if value < 5 or value > 86_400:
            raise ValueError(
                "Workflow timing values must be between 5 and 86400 seconds"
            )
        return value

    @field_validator("ai_provider")
    @classmethod
    def validate_ai_provider(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned and cleaned not in {"openai", "openai_compatible"}:
            raise ValueError(
                "AI_PROVIDER must be empty, 'openai' or 'openai_compatible'"
            )
        return cleaned

    @field_validator("ai_base_url")
    @classmethod
    def validate_ai_base_url(cls, value: str) -> str:
        cleaned = value.strip().rstrip("/")
        if not cleaned.startswith(("https://", "http://")):
            raise ValueError("AI_BASE_URL must be an http(s) URL")
        return cleaned

    @field_validator("ai_timeout_seconds")
    @classmethod
    def validate_ai_timeout(cls, value: float) -> float:
        if value <= 0 or value > 120:
            raise ValueError("AI_TIMEOUT_SECONDS must be between 0 and 120")
        return value

    @field_validator("ai_max_plan_chars")
    @classmethod
    def validate_ai_max_plan_chars(cls, value: int) -> int:
        if value < 1_000 or value > 200_000:
            raise ValueError("AI_MAX_PLAN_CHARS must be between 1000 and 200000")
        return value

    @model_validator(mode="after")
    def validate_workflow_retry_window(self) -> "Settings":
        if self.workflow_retry_max_seconds < self.workflow_retry_base_seconds:
            raise ValueError(
                "WORKFLOW_RETRY_MAX_SECONDS must be greater than or equal to "
                "WORKFLOW_RETRY_BASE_SECONDS"
            )
        return self

    @model_validator(mode="after")
    def validate_delivery_retry_window(self) -> "Settings":
        if (
            self.email_delivery_retry_max_seconds
            < self.email_delivery_retry_base_seconds
        ):
            raise ValueError(
                "EMAIL_DELIVERY_RETRY_MAX_SECONDS must be greater than or equal "
                "to EMAIL_DELIVERY_RETRY_BASE_SECONDS"
            )
        if (
            self.email_followup_max_delay_seconds
            < self.email_followup_min_delay_seconds
        ):
            raise ValueError(
                "EMAIL_FOLLOWUP_MAX_DELAY_SECONDS must be greater than or equal "
                "to EMAIL_FOLLOWUP_MIN_DELAY_SECONDS"
            )
        return self

    def people_discovery_problems(self) -> list[str]:
        problems: list[str] = []
        if not self.people_discovery_enabled:
            problems.append("People discovery is disabled.")
        if not self.people_discovery_provider:
            problems.append("People discovery provider is not configured.")
        if not self.people_discovery_api_base_url:
            problems.append("People discovery API base URL is not configured.")
        if (
            self.people_discovery_api_key is None
            or not self.people_discovery_api_key.get_secret_value().strip()
        ):
            problems.append("People discovery API key is not configured.")
        if (
            self.people_discovery_cursor_secret is None
            or not self.people_discovery_cursor_secret.get_secret_value().strip()
        ):
            problems.append("People discovery cursor secret is not configured.")
        return problems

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
    def platform_admin_email_set(self) -> frozenset[str]:
        return frozenset(
            email.strip().lower()
            for email in self.platform_admin_emails.split(",")
            if email.strip()
        )

    @property
    def business_library_storage_path(self) -> Path:
        configured = self.business_data_storage_dir.strip()
        if configured:
            return Path(configured).expanduser().resolve()
        return (_BACKEND_DIR / "var" / "business-data-library").resolve()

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
