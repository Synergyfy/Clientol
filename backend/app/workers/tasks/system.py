import socket
from datetime import datetime, timezone

from app.workers.celery_app import celery_app


@celery_app.task(
    bind=True,
    name="system.ping",
    autoretry_for=(Exception,),
    max_retries=3,
    retry_backoff=True,
    retry_jitter=True,
    acks_late=True,
)
def system_ping(self) -> dict[str, str]:
    """Harmless liveness task used to verify worker and queue wiring."""

    return {
        "status": "ok",
        "task_id": self.request.id or "-",
        "worker": socket.gethostname(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
