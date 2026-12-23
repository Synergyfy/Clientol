import logging

from celery import Celery
from celery.signals import setup_logging

from app.core.config import get_settings
from app.core.logging import configure_logging

settings = get_settings()
configure_logging(
    level=settings.log_level,
    log_format=settings.log_format,
    environment=settings.app_env,
    version=settings.app_version,
)

logger = logging.getLogger(__name__)

celery_app = Celery(
    "clientol",
    broker=settings.celery_broker_dsn,
    backend=settings.celery_backend_dsn,
    include=[
        "app.workers.tasks.system",
        "app.workers.tasks.email_delivery",
        "app.workers.tasks.workflows",
        "app.workers.tasks.business_library",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_default_queue="system",
    task_track_started=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    worker_hijack_root_logger=False,
    broker_connection_retry_on_startup=True,
    broker_transport_options={"visibility_timeout": 3600},
    result_expires=3600,
    task_soft_time_limit=240,
    task_time_limit=300,
    beat_schedule={
        # Bounded, idempotent sweeps. Every submission still passes the
        # pre-send safety gate immediately before SMTP.
        "email-delivery-process-due": {
            "task": "email_delivery.process_due_attempts",
            "schedule": 60.0,
        },
        "email-delivery-recover-stale": {
            "task": "email_delivery.recover_stale_attempts",
            "schedule": 300.0,
        },
        "workflow-process-due": {
            "task": "workflows.process_due_executions",
            "schedule": 60.0,
        },
        "business-library-sync-due": {
            "task": "business_library.process_due_source_syncs",
            "schedule": 300.0,
        },
        "workflow-recover-stale": {
            "task": "workflows.recover_stale_executions",
            "schedule": 300.0,
        },
    },
)


@setup_logging.connect
def configure_celery_logging(**_: object) -> None:
    """Use the application's structured logging instead of Celery's default."""

    configure_logging(
        level=settings.log_level,
        log_format=settings.log_format,
        environment=settings.app_env,
        version=settings.app_version,
    )
