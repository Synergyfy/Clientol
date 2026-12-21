import redis

from app.core.config import get_settings
from app.discovery.pdl import PDLConnector
from app.discovery.people_base import PeopleDiscoveryConnector
from app.discovery.rate_limit import RedisSlidingWindowLimiter

_PEOPLE_CONNECTORS: dict[str, PeopleDiscoveryConnector] = {}


def _default_connectors() -> dict[str, PeopleDiscoveryConnector]:
    settings = get_settings()
    if settings.people_discovery_provider != "pdl":
        return {}

    redis_client = redis.Redis.from_url(
        settings.redis_dsn,
        socket_timeout=settings.people_discovery_rate_limit_redis_timeout_seconds,
        socket_connect_timeout=(
            settings.people_discovery_rate_limit_redis_timeout_seconds
        ),
        decode_responses=True,
    )
    limiter = RedisSlidingWindowLimiter(
        client=redis_client,
        key="clientol:discovery:rate:people:pdl",
        limit=settings.people_discovery_rate_limit_per_minute,
        window_seconds=settings.people_discovery_rate_limit_window_seconds,
    )
    api_key = (
        settings.people_discovery_api_key.get_secret_value()
        if settings.people_discovery_api_key is not None
        else None
    )
    return {
        "pdl": PDLConnector(
            base_url=settings.people_discovery_api_base_url,
            api_key=api_key,
            timeout_seconds=settings.people_discovery_http_timeout_seconds,
            user_agent=settings.discovery_user_agent,
            limiter=limiter,
            max_retries=settings.people_discovery_max_retries,
            max_retry_delay_seconds=(
                settings.people_discovery_max_retry_delay_seconds
            ),
        )
    }


def get_people_connector(
    connector_key: str | None,
) -> PeopleDiscoveryConnector | None:
    if not connector_key:
        return None
    if connector_key not in _PEOPLE_CONNECTORS:
        _PEOPLE_CONNECTORS.update(_default_connectors())
    return _PEOPLE_CONNECTORS.get(connector_key)


def register_people_connector(connector: PeopleDiscoveryConnector) -> None:
    """Register a reviewed people connector for tests or future use."""

    _PEOPLE_CONNECTORS[connector.key] = connector


def clear_people_connector_cache() -> None:
    _PEOPLE_CONNECTORS.clear()
