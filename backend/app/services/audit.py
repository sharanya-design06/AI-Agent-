import uuid
from collections.abc import Mapping

from sqlalchemy.orm import Session

from app.core.security import target_hash
from app.models.enums import AuditEvent
from app.models.user import AuditLog


def log_event(
    session: Session,
    event: AuditEvent,
    *,
    actor_id: uuid.UUID | None,
    actor_role: str,
    target_user_id: uuid.UUID | None = None,
    meta: Mapping[str, object] | None = None,
) -> None:
    """Add an audit row to the caller's transaction.

    ``meta`` must never hold user content. Targets are stored as keyed hashes only.
    """
    session.add(
        AuditLog(
            event=event.value,
            actor_id=actor_id,
            actor_role=actor_role,
            target_hash=target_hash(target_user_id) if target_user_id else None,
            meta=dict(meta or {}),
        )
    )
