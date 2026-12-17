from datetime import UTC, datetime, timedelta
from typing import Any, cast

from sqlalchemy import delete, select
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session
from sqlalchemy.sql.dml import Delete

from app.models.core import (
    AgentProposal,
    ChatMessage,
    CrisisEvent,
    Todo,
    VoiceEmotionEvent,
)
from app.models.enums import AccountStatus, AuditEvent
from app.models.user import AuditLog, OneTimeToken, Profile, User
from app.services.audit import log_event


def _delete(session: Session, statement: Delete) -> int:
    result = cast(CursorResult[Any], session.execute(statement))
    return result.rowcount or 0


def run_retention(session: Session) -> dict[str, int]:
    """Delete expired rows and record only aggregate counts in the audit log."""
    now = datetime.now(UTC)
    counts: dict[str, int] = {}

    profiles = session.scalars(select(Profile))
    for profile in profiles:
        counts["chat_messages"] = counts.get("chat_messages", 0) + _delete(
            session,
            delete(ChatMessage).where(
                ChatMessage.user_id == profile.user_id,
                ChatMessage.created_at < now - timedelta(days=profile.chat_retention_days),
            ),
        )

    counts["voice_emotion_events"] = _delete(
        session,
        delete(VoiceEmotionEvent).where(VoiceEmotionEvent.created_at < now - timedelta(days=90)),
    )
    counts["todos"] = _delete(
        session,
        delete(Todo).where(
            Todo.completed_at.is_not(None),
            Todo.completed_at < now - timedelta(days=30),
        ),
    )
    counts["one_time_tokens"] = _delete(
        session,
        delete(OneTimeToken).where(OneTimeToken.expires_at < now),
    )
    counts["pending_verification_accounts"] = _delete(
        session,
        delete(User).where(
            User.status == AccountStatus.PENDING_VERIFICATION,
            User.created_at < now - timedelta(days=7),
        ),
    )
    counts["agent_proposals"] = _delete(
        session,
        delete(AgentProposal).where(AgentProposal.expires_at < now),
    )
    counts["crisis_events"] = _delete(
        session,
        delete(CrisisEvent).where(CrisisEvent.occurred_at < now - timedelta(days=365)),
    )
    counts["audit_logs"] = _delete(
        session,
        delete(AuditLog).where(AuditLog.occurred_at < now - timedelta(days=365)),
    )

    log_event(
        session,
        AuditEvent.RETENTION_RUN,
        actor_id=None,
        actor_role="system",
        meta=counts,
    )
    session.commit()
    return counts
