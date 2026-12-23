"""Business Data Library import and source synchronisation tasks.

Imports are processed from private backend storage. Source sync sweeps only
attempt sources whose governing Admin explicitly enabled an approved schedule;
connectors that are not implemented record an honest unavailable run.
"""
from __future__ import annotations

import logging
import uuid

from app.db.session import SessionLocal
from app.services import business_library
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


@celery_app.task(
    bind=True,
    name="business_library.process_import",
    max_retries=0,
    acks_late=True,
)
def process_import_batch(self, batch_id: str) -> dict[str, object]:
    db = SessionLocal()
    try:
        batch = business_library.process_import_batch(
            db,
            batch_id=uuid.UUID(batch_id),
        )
        return {
            "batch_id": str(batch.id),
            "status": batch.status,
            "processed_rows": batch.processed_rows,
            "new_count": batch.new_count,
            "updated_count": batch.updated_count,
            "duplicate_count": batch.duplicate_count,
        }
    except Exception:
        db.rollback()
        logger.exception(
            "Business data library import task failed",
            extra={"event": "business_library_import_task_failed", "batch_id": batch_id},
        )
        raise
    finally:
        db.close()


@celery_app.task(
    bind=True,
    name="business_library.process_due_source_syncs",
    max_retries=0,
    acks_late=True,
)
def process_due_source_syncs(self, limit: int = 25) -> dict[str, int]:
    db = SessionLocal()
    try:
        runs = business_library.process_due_source_syncs(db, limit=limit)
        return {"attempted": len(runs)}
    except Exception:
        db.rollback()
        logger.exception(
            "Business data library scheduled sync sweep failed",
            extra={"event": "business_library_sync_sweep_failed"},
        )
        raise
    finally:
        db.close()
