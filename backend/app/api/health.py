import logging
from typing import Literal

from fastapi import APIRouter, Response, status
from pydantic import BaseModel
from redis import Redis
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import engine

logger = logging.getLogger(__name__)

router = APIRouter(tags=["system"])

CheckStatus = Literal["ok", "unavailable"]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    environment: str


class ReadinessResponse(BaseModel):
    status: Literal["ready", "not_ready"]
    checks: dict[str, CheckStatus]


def _check_database() -> CheckStatus:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception as exc:
        logger.warning(
            "Database readiness check failed",
            extra={"event": "readiness_database_failed", "error_type": type(exc).__name__},
        )
        return "unavailable"
    return "ok"


def _check_redis() -> CheckStatus:
    settings = get_settings()
    client = Redis.from_url(
        settings.redis_dsn,
        socket_connect_timeout=2,
        socket_timeout=2,
    )
    try:
        client.ping()
    except Exception as exc:
        logger.warning(
            "Redis readiness check failed",
            extra={"event": "readiness_redis_failed", "error_type": type(exc).__name__},
        )
        return "unavailable"
    finally:
        client.close()
    return "ok"


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Process health",
    description="Reports that the API process is running. Does not check dependencies.",
)
def health() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
    )


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={503: {"model": ReadinessResponse}},
    summary="Dependency readiness",
    description="Checks PostgreSQL and Redis connectivity.",
)
def readiness(response: Response) -> ReadinessResponse:
    checks: dict[str, CheckStatus] = {
        "database": _check_database(),
        "redis": _check_redis(),
    }
    ready = all(value == "ok" for value in checks.values())
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(
        status="ready" if ready else "not_ready",
        checks=checks,
    )
