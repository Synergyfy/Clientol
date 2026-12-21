"""Durable workflow execution tasks.

Tasks are thin wrappers around the shared workflow engine. They must remain
idempotent because beat scheduling and manual triggers can overlap.
"""
from __future__ import annotations

import logging
import uuid

from app.db.session import SessionLocal
from app.services import workflow_engine
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


@celery_app.task(
    bind=True,
    name="workflows.process_due_executions",
    max_retries=0,
    acks_late=True,
)
def process_due_executions(self, limit: int | None = None) -> dict[str, int]:
    db = SessionLocal()
    try:
        processed = workflow_engine.process_due_executions(db, limit=limit)
        return {"processed": len(processed)}
    except Exception:
        db.rollback()
        logger.exception(
            "Workflow due execution sweep failed",
            extra={"event": "workflow_due_sweep_failed"},
        )
        raise
    finally:
        db.close()


@celery_app.task(
    bind=True,
    name="workflows.recover_stale_executions",
    max_retries=0,
    acks_late=True,
)
def recover_stale_executions(self, limit: int | None = None) -> dict[str, int]:
    db = SessionLocal()
    try:
        recovered = workflow_engine.recover_stale_workflows(db, limit=limit)
        return {"recovered": len(recovered)}
    except Exception:
        db.rollback()
        logger.exception(
            "Workflow stale recovery failed",
            extra={"event": "workflow_stale_recovery_failed"},
        )
        raise
    finally:
        db.close()


@celery_app.task(
    bind=True,
    name="workflows.process_execution",
    max_retries=0,
    acks_late=True,
)
def process_execution(
    self,
    execution_id: str,
    actor_user_id: str | None = None,
    actor_membership_id: str | None = None,
) -> dict[str, str | None]:
    db = SessionLocal()
    try:
        execution = workflow_engine.get_execution_for_processing(
            db, execution_id=uuid.UUID(execution_id)
        ) if hasattr(workflow_engine, "get_execution_for_processing") else db.get(
            __import__("app.models.workflow", fromlist=["WorkflowExecution"]).WorkflowExecution,
            uuid.UUID(execution_id),
        )
        if execution is None:
            return {"status": "missing"}
        processed = workflow_engine.process_execution(
            db,
            execution=execution,
            actor_user_id=uuid.UUID(actor_user_id) if actor_user_id else None,
            actor_membership_id=(
                uuid.UUID(actor_membership_id) if actor_membership_id else None
            ),
        )
        return {
            "status": processed.status.value if processed is not None else "missing"
        }
    except Exception:
        db.rollback()
        logger.exception(
            "Workflow execution task failed",
            extra={
                "event": "workflow_execution_task_failed",
                "workflow_execution_id": execution_id,
            },
        )
        raise
    finally:
        db.close()
