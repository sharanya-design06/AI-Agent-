import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.errors import ApiError
from app.models.core import VoiceEmotionEvent
from app.services import privacy
from app.voice.service import MemoryVoiceEmotionService, VoiceEmotionService


def analyze(
    session: Session,
    user_id: uuid.UUID,
    audio_bytes: bytes,
    mime_type: str,
    *,
    service: VoiceEmotionService | None = None,
) -> dict[str, str]:
    if not privacy.list_consents(session, user_id)[2]["granted"]:
        raise ApiError(409, "CONSENT_REQUIRED", "Voice analysis is switched off.")
    if len(audio_bytes) > 2 * 1024 * 1024:
        raise ApiError(400, "VALIDATION_ERROR", "Recording is too large.")
    if mime_type not in {"audio/webm", "audio/ogg", "audio/wav"}:
        raise ApiError(400, "VALIDATION_ERROR", "Unsupported audio type.")
    if not audio_bytes:
        raise ApiError(400, "VALIDATION_ERROR", "Recording is empty.")

    analyzer = service or MemoryVoiceEmotionService()
    try:
        label = analyzer.analyze(audio_bytes)
    finally:
        # Audio is intentionally scoped to this function and is never written to disk.
        audio_bytes = b""

    row = VoiceEmotionEvent(user_id=user_id, label=label)
    session.add(row)
    session.commit()
    return {"label": label, "created_at": row.created_at.isoformat()}


def list_labels(session: Session, user_id: uuid.UUID) -> list[dict[str, str]]:
    rows = session.scalars(
        select(VoiceEmotionEvent)
        .where(VoiceEmotionEvent.user_id == user_id)
        .order_by(VoiceEmotionEvent.created_at.desc())
    )
    return [
        {"id": str(row.id), "label": row.label, "created_at": row.created_at.isoformat()}
        for row in rows
    ]


def delete_label(session: Session, user_id: uuid.UUID, label_id: uuid.UUID) -> None:
    row = session.get(VoiceEmotionEvent, label_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def clear_labels(session: Session, user_id: uuid.UUID) -> None:
    session.execute(delete(VoiceEmotionEvent).where(VoiceEmotionEvent.user_id == user_id))
    session.commit()
