import logging
import uuid

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.delivery import CampaignExecution
from app.models.enums import CampaignExecutionStatus
from app.services import email_delivery
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


@celery_app.task(
    name="email_delivery.process_due_attempts",
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 3},
)
def process_due_attempts(self, limit: int | None = None) -> dict[str, int]:
    db = SessionLocal()
    try:
        processed = email_delivery.process_due_attempts(
            db,
            limit=limit,
        )
        return {"processed": processed}
    finally:
        db.close()


@celery_app.task(
    name="email_delivery.process_execution",
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_kwargs={"max_retries": 3},
)
def process_execution(
    self,
    execution_id: str,
    limit: int | None = None,
) -> dict[str, int]:
    db = SessionLocal()
    try:
        execution = db.get(
            CampaignExecution,
            uuid.UUID(execution_id),
        )
        if execution is None:
            return {"processed": 0}
        processed = email_delivery.process_execution(
            db,
            execution=execution,
            limit=limit,
        )
        return {"processed": processed}
    finally:
        db.close()


@celery_app.task(name="email_delivery.recover_stale_attempts")
def recover_stale_attempts() -> dict[str, int]:
    db = SessionLocal()
    try:
        executions = list(
            db.scalars(
                select(CampaignExecution)
                .where(
                    CampaignExecution.status
                    == CampaignExecutionStatus.ACTIVE
                )
                .order_by(CampaignExecution.updated_at.asc())
                .limit(100)
            ).all()
        )
        recovered = 0
        for execution in executions:
            recovered += email_delivery.recover_stale_attempts(
                db,
                execution=execution,
                actor_user_id=None,
            )
        return {"recovered": recovered}
    finally:
        db.close()
