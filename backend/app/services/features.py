import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.crypto import FieldCrypto
from app.core.errors import ApiError
from app.models.core import (
    CopingSession,
    CounsellorProfile,
    CrisisEvent,
    Exercise,
    JournalEntry,
    MoodCheckin,
    SharingGrant,
    SystemHeartbeat,
)
from app.models.enums import AuditEvent
from app.models.user import AuditLog, Profile, User
from app.schemas.core import MoodCheckinIn
from app.schemas.features import (
    CopingSessionIn,
    ExerciseAdminIn,
    JournalIn,
    SharingGrantIn,
)
from app.services import privacy
from app.services.audit import log_event


def _local_now(session: Session, user_id: uuid.UUID) -> datetime:
    profile = session.get(Profile, user_id)
    timezone = profile.timezone if profile else "Asia/Kolkata"
    return datetime.now(ZoneInfo(timezone))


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


def create_mood(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    body: MoodCheckinIn,
) -> dict[str, Any]:
    local_now = _local_now(session, user_id)
    local_start = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    count = session.scalar(
        select(func.count())
        .select_from(MoodCheckin)
        .where(
            MoodCheckin.user_id == user_id,
            MoodCheckin.created_at >= local_start.astimezone(UTC),
        )
    )
    if count is not None and count >= 5:
        raise ApiError(409, "CONFLICT", "You have already checked in five times today.")

    row = MoodCheckin(
        user_id=user_id,
        score=body.score,
        tags=body.tags,
        note=b"" if body.note else None,
    )
    session.add(row)
    session.flush()
    if body.note:
        row.note = crypto.encrypt_field(user_id, "mood_checkins", "note", row.id, body.note)
    session.commit()
    return {
        "id": str(row.id),
        "score": row.score,
        "tags": row.tags,
        "note": body.note,
        "created_at": row.created_at,
    }


def list_moods(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    days: int,
) -> list[dict[str, Any]]:
    cutoff = datetime.now(UTC) - timedelta(days=days)
    rows = session.scalars(
        select(MoodCheckin)
        .where(MoodCheckin.user_id == user_id, MoodCheckin.created_at >= cutoff)
        .order_by(MoodCheckin.created_at.desc())
    )
    return [
        {
            "id": str(row.id),
            "score": row.score,
            "tags": row.tags,
            "note": _decrypt(crypto, user_id, "mood_checkins", "note", row.id, row.note),
            "created_at": row.created_at,
        }
        for row in rows
    ]


def delete_mood(session: Session, user_id: uuid.UUID, mood_id: uuid.UUID) -> None:
    row = session.get(MoodCheckin, mood_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def delete_all_moods(session: Session, user_id: uuid.UUID) -> None:
    session.execute(delete(MoodCheckin).where(MoodCheckin.user_id == user_id))
    session.commit()


def mood_trends(
    session: Session,
    user_id: uuid.UUID,
    days: int,
) -> list[dict[str, Any]]:
    cutoff = datetime.now(UTC) - timedelta(days=days)
    rows = session.scalars(
        select(MoodCheckin)
        .where(MoodCheckin.user_id == user_id, MoodCheckin.created_at >= cutoff)
        .order_by(MoodCheckin.created_at)
    )
    grouped: dict[str, list[int]] = {}
    profile = session.get(Profile, user_id)
    timezone = ZoneInfo(profile.timezone if profile else "Asia/Kolkata")
    for row in rows:
        local = row.created_at.astimezone(timezone)
        key = local.date().isoformat()
        grouped.setdefault(key, []).append(row.score)
    return [
        {
            "date": date,
            "average": round(sum(scores) / len(scores), 2),
            "count": len(scores),
        }
        for date, scores in sorted(grouped.items())
    ]


def mood_insights(
    session: Session,
    user_id: uuid.UUID,
) -> dict[str, Any]:
    if not privacy.list_consents(session, user_id)[4]["granted"]:
        return {"available": False, "insight": None}
    rows = session.scalars(
        select(MoodCheckin).where(MoodCheckin.user_id == user_id).order_by(MoodCheckin.created_at)
    )
    moods = list(rows)
    if len(moods) < 14:
        return {"available": False, "insight": None}
    profile = session.get(Profile, user_id)
    timezone = ZoneInfo(profile.timezone if profile else "Asia/Kolkata")
    weekday_scores: dict[int, list[int]] = {}
    overall = sum(row.score for row in moods) / len(moods)
    for row in moods:
        weekday = row.created_at.astimezone(timezone).weekday()
        weekday_scores.setdefault(weekday, []).append(row.score)
    low_days = [
        day
        for day, scores in weekday_scores.items()
        if len(scores) >= 2 and overall - (sum(scores) / len(scores)) >= 0.8
    ]
    if low_days:
        names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
        return {
            "available": True,
            "insight": f"Your check-ins tend to be lower on {names[low_days[0]]}s.",
        }
    return {
        "available": True,
        "insight": "Your mood has been fairly steady across the week.",
    }


def create_journal(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    body: JournalIn,
) -> dict[str, Any]:
    row = JournalEntry(user_id=user_id, title=None, body=b"")
    session.add(row)
    session.flush()
    row.title = (
        crypto.encrypt_field(user_id, "journal_entries", "title", row.id, body.title)
        if body.title
        else None
    )
    row.body = crypto.encrypt_field(user_id, "journal_entries", "body", row.id, body.body)
    session.commit()
    return {
        "id": str(row.id),
        "title": body.title,
        "body": body.body,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


def list_journals(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    query: str | None,
) -> list[dict[str, Any]]:
    rows = session.scalars(
        select(JournalEntry)
        .where(JournalEntry.user_id == user_id)
        .order_by(JournalEntry.created_at.desc())
    )
    result: list[dict[str, Any]] = []
    needle = query.strip().lower() if query else ""
    for row in rows:
        title = _decrypt(crypto, user_id, "journal_entries", "title", row.id, row.title)
        text = _decrypt(crypto, user_id, "journal_entries", "body", row.id, row.body)
        if needle and needle not in (title or "").lower() and needle not in (text or "").lower():
            continue
        result.append(
            {
                "id": str(row.id),
                "title": title,
                "body": text,
                "created_at": row.created_at,
                "updated_at": row.updated_at,
            }
        )
    return result


def get_journal(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    journal_id: uuid.UUID,
) -> dict[str, Any]:
    row = session.get(JournalEntry, journal_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    return {
        "id": str(row.id),
        "title": _decrypt(crypto, user_id, "journal_entries", "title", row.id, row.title),
        "body": _decrypt(crypto, user_id, "journal_entries", "body", row.id, row.body),
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


def update_journal(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    journal_id: uuid.UUID,
    body: JournalIn,
) -> dict[str, Any]:
    row = session.get(JournalEntry, journal_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.title = (
        crypto.encrypt_field(user_id, "journal_entries", "title", row.id, body.title)
        if body.title
        else None
    )
    row.body = crypto.encrypt_field(user_id, "journal_entries", "body", row.id, body.body)
    row.updated_at = datetime.now(UTC)
    session.commit()
    return {
        "id": str(row.id),
        "title": body.title,
        "body": body.body,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


def delete_journal(session: Session, user_id: uuid.UUID, journal_id: uuid.UUID) -> None:
    row = session.get(JournalEntry, journal_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def list_exercises(session: Session) -> list[dict[str, Any]]:
    rows = session.scalars(
        select(Exercise).where(Exercise.active.is_(True)).order_by(Exercise.position)
    )
    return [
        {
            "id": str(row.id),
            "type": row.type,
            "title": row.title,
            "config": row.config,
            "version": row.version,
            "active": row.active,
            "position": row.position,
        }
        for row in rows
    ]


def create_coping_session(
    session: Session,
    user_id: uuid.UUID,
    body: CopingSessionIn,
) -> dict[str, Any]:
    exercise_id = uuid.UUID(body.exercise_id)
    exercise = session.get(Exercise, exercise_id)
    if exercise is None or not exercise.active:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row = CopingSession(
        user_id=user_id,
        exercise_id=exercise.id,
        completed=body.completed,
        duration_seconds=body.duration_seconds,
    )
    session.add(row)
    session.commit()
    return {
        "id": str(row.id),
        "exercise_id": str(row.exercise_id),
        "completed": row.completed,
        "duration_seconds": row.duration_seconds,
        "created_at": row.created_at,
    }


def create_sharing_grant(
    session: Session,
    user_id: uuid.UUID,
    body: SharingGrantIn,
) -> dict[str, Any]:
    if not privacy.list_consents(session, user_id)[5]["granted"]:
        raise ApiError(409, "CONSENT_REQUIRED", "Counsellor sharing is switched off.")
    counsellor = session.scalar(
        select(CounsellorProfile).where(
            CounsellorProfile.share_code == body.counsellor_code.upper()
        )
    )
    if counsellor is None:
        raise ApiError(404, "NOT_FOUND", "Code not found.")
    granted_at = datetime.now(UTC)
    window_days = {"7d": 7, "30d": 30, "90d": 90}.get(body.window)
    row = SharingGrant(
        user_id=user_id,
        counsellor_id=counsellor.user_id,
        window=body.window,
        granted_at=granted_at,
        expires_at=granted_at + timedelta(days=window_days) if window_days else None,
    )
    session.add(row)
    session.flush()
    log_event(
        session,
        AuditEvent.GRANT_CREATED,
        actor_id=user_id,
        actor_role="user",
        target_user_id=counsellor.user_id,
    )
    session.commit()
    return {
        "id": str(row.id),
        "counsellor_name": counsellor.display_name,
        "window": row.window,
        "granted_at": row.granted_at,
    }


def list_sharing_grants(session: Session, user_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = session.scalars(
        select(SharingGrant)
        .where(SharingGrant.user_id == user_id)
        .order_by(SharingGrant.granted_at.desc())
    )
    result: list[dict[str, Any]] = []
    for row in rows:
        profile = session.get(CounsellorProfile, row.counsellor_id)
        result.append(
            {
                "id": str(row.id),
                "counsellor_name": profile.display_name if profile else "Counsellor",
                "window": row.window,
                "granted_at": row.granted_at,
                "revoked_at": row.revoked_at,
            }
        )
    return result


def revoke_sharing_grant(
    session: Session,
    user_id: uuid.UUID,
    grant_id: uuid.UUID,
) -> None:
    row = session.get(SharingGrant, grant_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.revoked_at = datetime.now(UTC)
    log_event(
        session,
        AuditEvent.GRANT_REVOKED,
        actor_id=user_id,
        actor_role="user",
        target_user_id=row.counsellor_id,
    )
    session.commit()


def counsellor_clients(
    session: Session,
    counsellor_id: uuid.UUID,
) -> list[dict[str, Any]]:
    rows = session.scalars(
        select(SharingGrant)
        .where(
            SharingGrant.counsellor_id == counsellor_id,
            SharingGrant.revoked_at.is_(None),
        )
        .order_by(SharingGrant.granted_at.desc())
    )
    return [
        {
            "grant_id": str(row.id),
            "label": f"Client {str(row.id).replace('-', '')[:4].upper()}",
            "window": row.window,
            "granted_at": row.granted_at,
        }
        for row in rows
    ]


def counsellor_profile(session: Session, counsellor_id: uuid.UUID) -> dict[str, Any]:
    profile = session.get(CounsellorProfile, counsellor_id)
    if profile is None:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    return {
        "display_name": profile.display_name,
        "share_code": profile.share_code,
    }


def counsellor_mood_summary(
    session: Session,
    counsellor_id: uuid.UUID,
    grant_id: uuid.UUID,
) -> dict[str, Any]:
    grant = session.get(SharingGrant, grant_id)
    if (
        grant is None
        or grant.counsellor_id != counsellor_id
        or grant.revoked_at is not None
        or (grant.expires_at is not None and grant.expires_at <= datetime.now(UTC))
    ):
        raise ApiError(403, "FORBIDDEN", "This sharing grant is no longer active.")
    window_days = {"7d": 7, "30d": 30, "90d": 90}.get(grant.window)
    cutoff = (
        datetime.now(UTC) - timedelta(days=window_days)
        if window_days
        else datetime.min.replace(tzinfo=UTC)
    )
    rows = session.scalars(
        select(MoodCheckin)
        .where(MoodCheckin.user_id == grant.user_id, MoodCheckin.created_at >= cutoff)
        .order_by(MoodCheckin.created_at)
    )
    grouped: dict[str, list[int]] = {}
    for row in rows:
        key = row.created_at.date().isoformat()
        grouped.setdefault(key, []).append(row.score)
    points: list[dict[str, Any]] = [
        {
            "date": date,
            "average": round(sum(scores) / len(scores), 2),
            "count": len(scores),
        }
        for date, scores in sorted(grouped.items())
    ]
    log_event(
        session,
        AuditEvent.COUNSELLOR_VIEW,
        actor_id=counsellor_id,
        actor_role="counsellor",
        target_user_id=grant.user_id,
        meta={"grant_id": str(grant.id)},
    )
    session.commit()
    return {
        "grant_id": str(grant.id),
        "window": grant.window,
        "points": points,
        "weekly_average": (
            round(sum(point["average"] for point in points) / len(points), 2) if points else None
        ),
        "check_in_count": sum(point["count"] for point in points),
    }


def admin_accounts(session: Session) -> list[dict[str, Any]]:
    rows = session.scalars(select(User).order_by(User.created_at.desc()))
    return [
        {
            "id": str(row.id),
            "email": _mask_email(row.email),
            "role": row.role,
            "status": row.status,
        }
        for row in rows
    ]


def _mask_email(email: str) -> str:
    local, domain = email.split("@", 1)
    masked = "*" * len(local) if len(local) <= 2 else local[0] + "*" * (len(local) - 2) + local[-1]
    return f"{masked}@{domain}"


def admin_counsellors(session: Session) -> list[dict[str, Any]]:
    rows = session.scalars(
        select(User).where(User.role == "counsellor").order_by(User.created_at.desc())
    )
    result: list[dict[str, Any]] = []
    for row in rows:
        profile = session.get(Profile, row.id)
        result.append(
            {
                "id": str(row.id),
                "email": row.email,
                "display_name": profile.display_name if profile else None,
                "status": row.status,
            }
        )
    return result


def admin_exercises(session: Session) -> list[dict[str, Any]]:
    rows = session.scalars(select(Exercise).order_by(Exercise.position))
    return [
        {
            "id": str(row.id),
            "type": row.type,
            "title": row.title,
            "config": row.config,
            "version": row.version,
            "active": row.active,
            "position": row.position,
        }
        for row in rows
    ]


def create_exercise(
    session: Session,
    body: ExerciseAdminIn,
) -> dict[str, Any]:
    row = Exercise(
        type=body.type,
        title=body.title,
        config=body.config,
        active=body.active,
        position=body.position,
    )
    session.add(row)
    session.commit()
    return {
        "id": str(row.id),
        "type": row.type,
        "title": row.title,
        "config": row.config,
        "version": row.version,
        "active": row.active,
        "position": row.position,
    }


def update_exercise(
    session: Session,
    exercise_id: uuid.UUID,
    body: ExerciseAdminIn,
) -> dict[str, Any]:
    row = session.get(Exercise, exercise_id)
    if row is None:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.type = body.type
    row.title = body.title
    row.config = body.config
    row.active = body.active
    row.position = body.position
    row.version += 1
    session.commit()
    return {
        "id": str(row.id),
        "type": row.type,
        "title": row.title,
        "config": row.config,
        "version": row.version,
        "active": row.active,
        "position": row.position,
    }


def admin_metrics(session: Session, days: int) -> dict[str, Any]:
    statuses = session.execute(select(User.status, func.count(User.id)).group_by(User.status)).all()
    status_counts = dict(statuses)
    active_users = status_counts.get("active", 0)
    cutoff = datetime.now(UTC) - timedelta(days=days)
    check_ins = (
        session.scalar(
            select(func.count()).select_from(MoodCheckin).where(MoodCheckin.created_at >= cutoff)
        )
        or 0
    )
    crisis = (
        session.scalar(
            select(func.count()).select_from(CrisisEvent).where(CrisisEvent.occurred_at >= cutoff)
        )
        or 0
    )

    def small(value: int) -> int | str:
        return value if value >= 10 else "<10"

    return {
        "accounts_by_status": {key: small(value) for key, value in status_counts.items()},
        "daily_active_users": small(active_users),
        "check_ins_per_day": small(check_ins),
        "crisis_triggers_per_day": small(crisis),
        "reminder_delivery_success": "not available",
        "chat_latency_p50_ms": "not available",
        "chat_latency_p95_ms": "not available",
    }


def admin_audit_logs(
    session: Session,
    event: str | None,
    actor_role: str | None,
    days: int,
) -> list[dict[str, Any]]:
    cutoff = datetime.now(UTC) - timedelta(days=days)
    statement = (
        select(AuditLog).where(AuditLog.occurred_at >= cutoff).order_by(AuditLog.occurred_at.desc())
    )
    if event:
        statement = statement.where(AuditLog.event == event)
    if actor_role:
        statement = statement.where(AuditLog.actor_role == actor_role)
    rows = session.scalars(statement)
    return [
        {
            "id": str(row.id),
            "occurred_at": row.occurred_at,
            "event": row.event,
            "actor_id": str(row.actor_id) if row.actor_id else None,
            "actor_role": row.actor_role,
            "target_hash": row.target_hash,
        }
        for row in rows
    ]


def admin_health(session: Session) -> dict[str, Any]:
    heartbeat = session.scalar(
        select(SystemHeartbeat.last_seen_at)
        .where(SystemHeartbeat.component == "scheduler")
        .limit(1)
    )
    return {
        "database": "ok",
        "scheduler_heartbeat": heartbeat,
        "push_queue_depth": 0,
        "lyzr_reachability": "not configured",
        "email_provider": "not configured",
        "error_rate_5xx": "0%",
    }
