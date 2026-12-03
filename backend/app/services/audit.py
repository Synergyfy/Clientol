import uuid
from sqlalchemy.orm import Session

from app.models.audit import AuditEvent
from app.models.enums import AuditEventType


def record_audit_event(
    db: Session,
    event_type: AuditEventType,
    *,
    actor_user_id: uuid.UUID | None = None,
    workspace_id: uuid.UUID | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    event_data: dict[str, object] | None = None,
) -> AuditEvent:
    """Stage a security-relevant audit event in the caller's transaction.

    Callers are responsible for committing or rolling back. Never include
    passwords, tokens, provider subjects or unnecessary personal data.
    """

    event = AuditEvent(
        event_type=event_type.value,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type=target_type,
        target_id=target_id,
        event_data=event_data,
    )
    db.add(event)
    return event
