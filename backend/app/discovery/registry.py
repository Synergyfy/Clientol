import redis

from app.core.config import get_settings
from app.discovery.base import DiscoveryConnector
from app.discovery.gleif import GLEIFConnector
from app.discovery.rate_limit import RedisSlidingWindowLimiter

_CONNECTORS: dict[str, DiscoveryConnector] = {}


def _default_connectors() -> dict[str, DiscoveryConnector]:
    settings = get_settings()
    redis_client = redis.Redis.from_url(
        settings.redis_dsn,
        socket_timeout=settings.discovery_rate_limit_redis_timeout_seconds,
        socket_connect_timeout=settings.discovery_rate_limit_redis_timeout_seconds,
        decode_responses=True,
    )
    limiter = RedisSlidingWindowLimiter(
        client=redis_client,
        key="clientol:discovery:rate:gleif",
        limit=settings.discovery_rate_limit_per_minute,
        window_seconds=settings.discovery_rate_limit_window_seconds,
    )
    return {
        "gleif": GLEIFConnector(
            base_url=settings.gleif_api_base_url,
            timeout_seconds=settings.discovery_http_timeout_seconds,
            user_agent=settings.discovery_user_agent,
            limiter=limiter,
            max_retries=settings.discovery_max_retries,
            max_retry_delay_seconds=settings.discovery_max_retry_delay_seconds,
        )
    }


def get_connector(connector_key: str | None) -> DiscoveryConnector | None:
    if not connector_key:
        return None
    if connector_key not in _CONNECTORS:
        defaults = _default_connectors()
        _CONNECTORS.update(defaults)
    return _CONNECTORS.get(connector_key)


def register_connector(connector: DiscoveryConnector) -> None:
    """Register a connector for tests or future approved sources."""

    _CONNECTORS[connector.key] = connector


def clear_connector_cache() -> None:
    _CONNECTORS.clear()
