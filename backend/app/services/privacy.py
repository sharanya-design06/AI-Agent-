import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core.crypto import FieldCrypto
from app.core.errors import ApiError
from app.models.core import (
    ChatMessage,
    CompanionMemory,
    ConsentRecord,
    JournalEntry,
    MoodCheckin,
    PushSubscription,
    Reminder,
    Routine,
    RoutineStep,
    SharingGrant,
    Todo,
    TrustedContact,
    VoiceEmotionEvent,
)
from app.models.enums import AuditEvent
from app.models.user import Profile
from app.schemas.core import TrustedContactIn
from app.services.audit import log_event

CONSENT_CATALOG: dict[str, tuple[int, str, bool]] = {
    "core_processing": (
        1,
        "Store your account and content. Required to have an account.",
        True,
    ),
    "ai_chat": (1, "Let Maxi's AI respond to your messages.", False),
    "voice_analysis": (
        1,
        "Notice your tone when you tap the mic. Audio is never stored.",
        False,
    ),
    "push_notifications": (
        1,
        "Reminders, alarms and routine prompts on this device.",
        False,
    ),
    "mood_insights": (
        1,
        "Gentle patterns from your check-ins (needs 14+).",
        False,
    ),
    "counsellor_sharing": (
        1,
        "Allow sharing your mood summary with a counsellor you choose.",
        False,
    ),
    "pilot_research": (1, "Anonymised, aggregated numbers only.", False),
}


def _latest_consents(session: Session, user_id: uuid.UUID) -> dict[str, ConsentRecord]:
    rows = session.scalars(
        select(ConsentRecord)
        .where(ConsentRecord.user_id == user_id)
        .order_by(ConsentRecord.key, ConsentRecord.created_at.desc())
    )
    latest: dict[str, ConsentRecord] = {}
    for row in rows:
        latest.setdefault(row.key, row)
    return latest


def list_consents(session: Session, user_id: uuid.UUID) -> list[dict[str, Any]]:
    latest = _latest_consents(session, user_id)
    result: list[dict[str, Any]] = []
    for key, (version, text, required) in CONSENT_CATALOG.items():
        row = latest.get(key)
        result.append(
            {
                "key": key,
                "version": version,
                "text": text,
                "required": required,
                "granted": row.granted if row else required,
            }
        )
    return result


def change_consent(
    session: Session,
    user_id: uuid.UUID,
    key: str,
    granted: bool,
    *,
    actor_role: str,
) -> dict[str, Any]:
    if key not in CONSENT_CATALOG:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    if key == "core_processing" and not granted:
        raise ApiError(
            400,
            "VALIDATION_ERROR",
            "Core processing is required.",
            fields={"granted": "Core processing cannot be withdrawn."},
        )

    version, text, required = CONSENT_CATALOG[key]
    session.add(ConsentRecord(user_id=user_id, key=key, version=version, granted=granted))
    if key == "push_notifications" and not granted:
        session.execute(delete(PushSubscription).where(PushSubscription.user_id == user_id))
    if key == "counsellor_sharing" and not granted:
        session.execute(
            update(SharingGrant)
            .where(
                SharingGrant.user_id == user_id,
                SharingGrant.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
    log_event(
        session,
        AuditEvent.CONSENT_CHANGED,
        actor_id=user_id,
        actor_role=actor_role,
        target_user_id=user_id,
        meta={"key": key, "granted": granted},
    )
    session.commit()
    return {
        "key": key,
        "version": version,
        "text": text,
        "required": required,
        "granted": granted,
    }


def list_memory(session: Session, crypto: FieldCrypto, user_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = session.scalars(
        select(CompanionMemory)
        .where(CompanionMemory.user_id == user_id)
        .order_by(CompanionMemory.created_at.desc())
    )
    return [
        {
            "id": str(row.id),
            "category": row.category,
            "note": crypto.decrypt_field(user_id, "companion_memory", "note", row.id, row.note),
            "created_at": row.created_at,
        }
        for row in rows
    ]


def delete_memory(session: Session, user_id: uuid.UUID, memory_id: uuid.UUID) -> None:
    row = session.get(CompanionMemory, memory_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def clear_memory(session: Session, user_id: uuid.UUID) -> None:
    session.execute(delete(CompanionMemory).where(CompanionMemory.user_id == user_id))
    session.commit()


def get_trusted_contact(
    session: Session, crypto: FieldCrypto, user_id: uuid.UUID
) -> dict[str, str | None] | None:
    row = session.get(TrustedContact, user_id)
    if row is None:
        return None
    return {
        "name": crypto.decrypt_field(user_id, "trusted_contacts", "name", user_id, row.name),
        "phone": crypto.decrypt_field(user_id, "trusted_contacts", "phone", user_id, row.phone),
        "relationship": (
            crypto.decrypt_field(
                user_id, "trusted_contacts", "relationship", user_id, row.relationship
            )
            if row.relationship is not None
            else None
        ),
    }


def put_trusted_contact(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    body: TrustedContactIn,
) -> dict[str, str | None]:
    row = session.get(TrustedContact, user_id)
    name = crypto.encrypt_field(user_id, "trusted_contacts", "name", user_id, body.name)
    phone = crypto.encrypt_field(user_id, "trusted_contacts", "phone", user_id, body.phone)
    relationship = (
        crypto.encrypt_field(
            user_id, "trusted_contacts", "relationship", user_id, body.relationship
        )
        if body.relationship is not None
        else None
    )
    if row is None:
        row = TrustedContact(
            user_id=user_id,
            name=name,
            phone=phone,
            relationship=relationship,
        )
        session.add(row)
    else:
        row.name = name
        row.phone = phone
        row.relationship = relationship
    session.commit()
    return {
        "name": body.name,
        "phone": body.phone,
        "relationship": body.relationship,
    }


def delete_trusted_contact(session: Session, user_id: uuid.UUID) -> None:
    row = session.get(TrustedContact, user_id)
    if row is None:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def _decrypt(
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    table: str,
    column: str,
    row_id: uuid.UUID,
    value: bytes | None,
) -> str | None:
    if value is None:
        return None
    return crypto.decrypt_field(user_id, table, column, row_id, value)


def export_user(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    *,
    actor_role: str,
) -> dict[str, Any]:
    profile = session.get(Profile, user_id)
    consents = list_consents(session, user_id)
    moods = session.scalars(
        select(MoodCheckin).where(MoodCheckin.user_id == user_id).order_by(MoodCheckin.created_at)
    )
    journals = session.scalars(
        select(JournalEntry)
        .where(JournalEntry.user_id == user_id)
        .order_by(JournalEntry.created_at)
    )
    reminders = session.scalars(
        select(Reminder).where(Reminder.user_id == user_id).order_by(Reminder.remind_at)
    )
    todos = session.scalars(select(Todo).where(Todo.user_id == user_id).order_by(Todo.id))
    routines = session.scalars(
        select(Routine).where(Routine.user_id == user_id).order_by(Routine.id)
    )
    memory = list_memory(session, crypto, user_id)
    voices = session.scalars(
        select(VoiceEmotionEvent)
        .where(VoiceEmotionEvent.user_id == user_id)
        .order_by(VoiceEmotionEvent.created_at)
    )
    retention_days = profile.chat_retention_days if profile else 30
    cutoff = datetime.now(UTC) - timedelta(days=retention_days)
    chats = session.scalars(
        select(ChatMessage)
        .where(ChatMessage.user_id == user_id, ChatMessage.created_at >= cutoff)
        .order_by(ChatMessage.created_at)
    )

    routine_data: list[dict[str, Any]] = []
    for routine in routines:
        steps = session.scalars(
            select(RoutineStep)
            .where(RoutineStep.routine_id == routine.id)
            .order_by(RoutineStep.position)
        )
        routine_data.append(
            {
                "id": routine.id,
                "name": _decrypt(crypto, user_id, "routines", "name", routine.id, routine.name),
                "active": routine.active,
                "steps": [
                    {
                        "id": step.id,
                        "time_of_day": step.time_of_day,
                        "days": step.days,
                        "text": _decrypt(
                            crypto,
                            user_id,
                            "routine_steps",
                            "text",
                            step.id,
                            step.text,
                        ),
                        "position": step.position,
                        "next_fire_at": step.next_fire_at,
                    }
                    for step in steps
                ],
            }
        )

    result: dict[str, Any] = {
        "profile": (
            {
                "display_name": profile.display_name,
                "timezone": profile.timezone,
                "language": profile.language,
                "companion_sound": profile.companion_sound,
                "push_show_text": profile.push_show_text,
                "chat_retention_days": profile.chat_retention_days,
                "onboarding_complete": profile.onboarding_complete,
            }
            if profile
            else None
        ),
        "consents": consents,
        "mood": [
            {
                "id": row.id,
                "score": row.score,
                "tags": row.tags,
                "note": _decrypt(crypto, user_id, "mood_checkins", "note", row.id, row.note),
                "created_at": row.created_at,
            }
            for row in moods
        ],
        "journal": [
            {
                "id": row.id,
                "title": _decrypt(crypto, user_id, "journal_entries", "title", row.id, row.title),
                "body": _decrypt(crypto, user_id, "journal_entries", "body", row.id, row.body),
                "created_at": row.created_at,
                "updated_at": row.updated_at,
            }
            for row in journals
        ],
        "reminders": [
            {
                "id": row.id,
                "kind": row.kind,
                "text": _decrypt(crypto, user_id, "reminders", "text", row.id, row.text),
                "remind_at": row.remind_at,
                "repeat": row.repeat,
                "next_fire_at": row.next_fire_at,
                "status": row.status,
            }
            for row in reminders
        ],
        "todos": [
            {
                "id": row.id,
                "title": _decrypt(crypto, user_id, "todos", "title", row.id, row.title),
                "notes": _decrypt(crypto, user_id, "todos", "notes", row.id, row.notes),
                "due_at": row.due_at,
                "priority": row.priority,
                "nudges_on": row.nudges_on,
                "nudge_24h_sent": row.nudge_24h_sent,
                "nudge_2h_sent": row.nudge_2h_sent,
                "completed_at": row.completed_at,
            }
            for row in todos
        ],
        "routines": routine_data,
        "memory": memory,
        "voice_labels": [
            {"id": row.id, "label": row.label, "created_at": row.created_at} for row in voices
        ],
        "chat": [
            {
                "id": row.id,
                "role": row.role,
                "content": _decrypt(
                    crypto, user_id, "chat_messages", "content", row.id, row.content
                ),
                "created_at": row.created_at,
            }
            for row in chats
        ],
    }
    log_event(
        session,
        AuditEvent.EXPORT,
        actor_id=user_id,
        actor_role=actor_role,
        target_user_id=user_id,
    )
    session.commit()
    return result
