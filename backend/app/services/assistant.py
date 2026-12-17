import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.crypto import FieldCrypto
from app.core.errors import ApiError
from app.models.core import (
    PushSubscription,
    Reminder,
    Routine,
    RoutineStep,
    Todo,
)
from app.models.user import Profile
from app.schemas.assistant import (
    PushSubscriptionIn,
    ReminderIn,
    ReminderParseIn,
    RoutineIn,
    TodoIn,
)


def _timezone(session: Session, user_id: uuid.UUID) -> ZoneInfo:
    profile = session.get(Profile, user_id)
    return ZoneInfo(profile.timezone if profile else "Asia/Kolkata")


def _next_fire(now: datetime, repeat: str) -> datetime:
    if repeat == "none":
        return now
    if repeat == "daily":
        return now + timedelta(days=1)
    if repeat == "weekdays":
        candidate = now + timedelta(days=1)
        while candidate.weekday() >= 5:
            candidate += timedelta(days=1)
        return candidate
    candidate = now + timedelta(days=7)
    return candidate


def parse_reminder(
    session: Session,
    user_id: uuid.UUID,
    body: ReminderParseIn,
) -> dict[str, Any]:
    text = body.text.strip()
    lower = text.lower()
    match = re.search(
        r"(tomorrow|today|tonight|\d{4}-\d{2}-\d{2})"
        r"(?:\s+(?:at\s*)?)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?",
        lower,
    )
    if match is None:
        raise ApiError(422, "UNPROCESSABLE", "I could not understand the time.")
    local = datetime.now(_timezone(session, user_id))
    date_token = match.group(1)  # noqa: S105
    if date_token == "tomorrow":  # noqa: S105
        local += timedelta(days=1)
    elif date_token == "today":  # noqa: S105
        pass
    elif re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_token):
        local = datetime.strptime(date_token, "%Y-%m-%d").replace(tzinfo=local.tzinfo)
    hour = int(match.group(2))
    minute = int(match.group(3) or 0)
    if match.group(4) == "pm" and hour < 12:
        hour += 12
    if match.group(4) == "am" and hour == 12:
        hour = 0
    remind_at = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if remind_at <= datetime.now(remind_at.tzinfo) + timedelta(minutes=1):
        raise ApiError(422, "UNPROCESSABLE", "The reminder time must be in the future.")
    kind = "alarm" if "alarm" in lower or "wake" in lower else "reminder"
    repeat = "daily" if "daily" in lower or "every day" in lower else "none"
    cleaned = re.sub(r"^(?:remind me to|remind me|alarm)\s*", "", text, flags=re.IGNORECASE)
    cleaned = re.sub(
        r"\s+(?:tomorrow|today|tonight)(?:\s+at\s+\d+.*)?$",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    return {
        "kind": kind,
        "text": cleaned.strip() or text,
        "remind_at": remind_at,
        "repeat": repeat,
    }


def create_reminder(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    body: ReminderIn,
) -> dict[str, Any]:
    now = datetime.now(UTC)
    remind_at = body.remind_at.astimezone(UTC)
    if remind_at < now + timedelta(minutes=1):
        raise ApiError(422, "UNPROCESSABLE", "The reminder time must be in the future.")
    if remind_at > now + timedelta(days=365):
        raise ApiError(422, "UNPROCESSABLE", "The reminder time must be within one year.")
    active = session.scalar(
        select(func.count())
        .select_from(Reminder)
        .where(Reminder.user_id == user_id, Reminder.status == "active")
    )
    if active is not None and active >= 100:
        raise ApiError(409, "CONFLICT", "The active reminder limit was reached.")
    row = Reminder(
        user_id=user_id,
        kind=body.kind,
        text=b"",
        remind_at=remind_at,
        repeat=body.repeat,
        next_fire_at=remind_at,
        status="active",
    )
    session.add(row)
    session.flush()
    row.text = crypto.encrypt_field(user_id, "reminders", "text", row.id, body.text)
    session.commit()
    return _reminder_out(row, body.text)


def _reminder_out(row: Reminder, text: str) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "kind": row.kind,
        "text": text,
        "remind_at": row.remind_at,
        "repeat": row.repeat,
        "next_fire_at": row.next_fire_at,
        "status": row.status,
    }


def list_reminders(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
) -> list[dict[str, Any]]:
    rows = session.scalars(
        select(Reminder).where(Reminder.user_id == user_id).order_by(Reminder.next_fire_at)
    )
    return [
        _reminder_out(
            row,
            crypto.decrypt_field(user_id, "reminders", "text", row.id, row.text),
        )
        for row in rows
    ]


def update_reminder(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    reminder_id: uuid.UUID,
    body: ReminderIn,
) -> dict[str, Any]:
    row = session.get(Reminder, reminder_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.kind = body.kind
    row.text = crypto.encrypt_field(user_id, "reminders", "text", row.id, body.text)
    row.remind_at = body.remind_at.astimezone(UTC)
    row.repeat = body.repeat
    row.next_fire_at = row.remind_at
    row.status = "active"
    session.commit()
    return _reminder_out(row, body.text)


def delete_reminder(session: Session, user_id: uuid.UUID, reminder_id: uuid.UUID) -> None:
    row = session.get(Reminder, reminder_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def pause_reminder(session: Session, user_id: uuid.UUID, reminder_id: uuid.UUID) -> None:
    row = session.get(Reminder, reminder_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.status = "paused" if row.status == "active" else "active"
    session.commit()


def snooze_reminder(
    session: Session,
    user_id: uuid.UUID,
    reminder_id: uuid.UUID,
    minutes: int,
) -> None:
    row = session.get(Reminder, reminder_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.next_fire_at = datetime.now(UTC) + timedelta(minutes=minutes)
    row.status = "active"
    session.commit()


def dismiss_reminder(session: Session, user_id: uuid.UUID, reminder_id: uuid.UUID) -> None:
    row = session.get(Reminder, reminder_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.status = "done"
    session.commit()


def create_todo(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    body: TodoIn,
) -> dict[str, Any]:
    open_count = session.scalar(
        select(func.count())
        .select_from(Todo)
        .where(Todo.user_id == user_id, Todo.completed_at.is_(None))
    )
    if open_count is not None and open_count >= 500:
        raise ApiError(409, "CONFLICT", "The open to-do limit was reached.")
    row = Todo(
        user_id=user_id,
        title=b"",
        notes=b"" if body.notes else None,
        due_at=body.due_at.astimezone(UTC) if body.due_at else None,
        priority=body.priority,
        nudges_on=body.nudges_on,
    )
    session.add(row)
    session.flush()
    row.title = crypto.encrypt_field(user_id, "todos", "title", row.id, body.title)
    if body.notes:
        row.notes = crypto.encrypt_field(user_id, "todos", "notes", row.id, body.notes)
    session.commit()
    return _todo_out(row, body.title, body.notes)


def _todo_out(row: Todo, title: str, notes: str | None) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "title": title,
        "notes": notes,
        "due_at": row.due_at,
        "priority": row.priority,
        "nudges_on": row.nudges_on,
        "completed_at": row.completed_at,
    }


def list_todos(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
) -> list[dict[str, Any]]:
    rows = session.scalars(select(Todo).where(Todo.user_id == user_id).order_by(Todo.due_at))
    return [
        _todo_out(
            row,
            crypto.decrypt_field(user_id, "todos", "title", row.id, row.title),
            (
                crypto.decrypt_field(user_id, "todos", "notes", row.id, row.notes)
                if row.notes
                else None
            ),
        )
        for row in rows
    ]


def update_todo(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    todo_id: uuid.UUID,
    body: TodoIn,
) -> dict[str, Any]:
    row = session.get(Todo, todo_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.title = crypto.encrypt_field(user_id, "todos", "title", row.id, body.title)
    row.notes = (
        crypto.encrypt_field(user_id, "todos", "notes", row.id, body.notes) if body.notes else None
    )
    row.due_at = body.due_at.astimezone(UTC) if body.due_at else None
    row.priority = body.priority
    row.nudges_on = body.nudges_on
    session.commit()
    return _todo_out(row, body.title, body.notes)


def complete_todo(
    session: Session,
    user_id: uuid.UUID,
    todo_id: uuid.UUID,
    completed: bool,
) -> None:
    row = session.get(Todo, todo_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    row.completed_at = datetime.now(UTC) if completed else None
    session.commit()


def delete_todo(session: Session, user_id: uuid.UUID, todo_id: uuid.UUID) -> None:
    row = session.get(Todo, todo_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def list_routines(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
) -> list[dict[str, Any]]:
    routines = session.scalars(select(Routine).where(Routine.user_id == user_id))
    result: list[dict[str, Any]] = []
    for routine in routines:
        steps = session.scalars(
            select(RoutineStep)
            .where(RoutineStep.routine_id == routine.id)
            .order_by(RoutineStep.position)
        )
        result.append(
            {
                "id": str(routine.id),
                "name": crypto.decrypt_field(user_id, "routines", "name", routine.id, routine.name),
                "active": routine.active,
                "steps": [
                    {
                        "id": str(step.id),
                        "time_of_day": step.time_of_day,
                        "text": crypto.decrypt_field(
                            user_id, "routine_steps", "text", step.id, step.text
                        ),
                        "days": step.days,
                        "position": step.position,
                        "next_fire_at": step.next_fire_at,
                    }
                    for step in steps
                ],
            }
        )
    return result


def create_routine(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    body: RoutineIn,
) -> dict[str, Any]:
    count = session.scalar(
        select(func.count()).select_from(Routine).where(Routine.user_id == user_id)
    )
    if count is not None and count >= 10:
        raise ApiError(409, "CONFLICT", "The routine limit was reached.")
    routine = Routine(user_id=user_id, name=b"", active=body.active)
    session.add(routine)
    session.flush()
    routine.name = crypto.encrypt_field(user_id, "routines", "name", routine.id, body.name)
    for position, step in enumerate(body.steps):
        next_fire = _next_routine_fire(session, user_id, step.time_of_day, step.days)
        row = RoutineStep(
            routine_id=routine.id,
            time_of_day=step.time_of_day,
            days=step.days,
            text=b"",
            position=position,
            next_fire_at=next_fire,
        )
        session.add(row)
        session.flush()
        row.text = crypto.encrypt_field(user_id, "routine_steps", "text", row.id, step.text)
    session.commit()
    return next(
        row for row in list_routines(session, crypto, user_id) if row["id"] == str(routine.id)
    )


def update_routine(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    routine_id: uuid.UUID,
    body: RoutineIn,
) -> dict[str, Any]:
    routine = session.get(Routine, routine_id)
    if routine is None or routine.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    routine.name = crypto.encrypt_field(user_id, "routines", "name", routine.id, body.name)
    routine.active = body.active
    session.execute(delete(RoutineStep).where(RoutineStep.routine_id == routine.id))
    for position, step in enumerate(body.steps):
        next_fire = _next_routine_fire(session, user_id, step.time_of_day, step.days)
        row = RoutineStep(
            routine_id=routine.id,
            time_of_day=step.time_of_day,
            days=step.days,
            text=b"",
            position=position,
            next_fire_at=next_fire,
        )
        session.add(row)
        session.flush()
        row.text = crypto.encrypt_field(user_id, "routine_steps", "text", row.id, step.text)
    session.commit()
    return next(
        row for row in list_routines(session, crypto, user_id) if row["id"] == str(routine.id)
    )


def _next_routine_fire(
    session: Session,
    user_id: uuid.UUID,
    time_of_day: str,
    days: list[int],
) -> datetime:
    local = datetime.now(_timezone(session, user_id))
    hour, minute = (int(part) for part in time_of_day.split(":"))
    for offset in range(8):
        candidate = (local + timedelta(days=offset)).replace(
            hour=hour, minute=minute, second=0, microsecond=0
        )
        day = (candidate.weekday() + 1) % 7
        if day in days and (offset > 0 or candidate > local):
            return candidate.astimezone(UTC)
    raise ApiError(422, "UNPROCESSABLE", "No valid routine day was provided.")


def delete_routine(session: Session, user_id: uuid.UUID, routine_id: uuid.UUID) -> None:
    row = session.get(Routine, routine_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def subscribe_push(
    session: Session,
    user_id: uuid.UUID,
    body: PushSubscriptionIn,
) -> None:
    existing = session.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == body.endpoint)
    )
    if existing:
        if existing.user_id != user_id:
            raise ApiError(409, "CONFLICT", "This subscription belongs to another user.")
        existing.p256dh = body.p256dh
        existing.auth = body.auth
    else:
        session.add(
            PushSubscription(
                user_id=user_id,
                endpoint=body.endpoint,
                p256dh=body.p256dh,
                auth=body.auth,
            )
        )
    session.commit()


def unsubscribe_push(session: Session, user_id: uuid.UUID, endpoint: str) -> None:
    session.execute(
        delete(PushSubscription).where(
            PushSubscription.user_id == user_id,
            PushSubscription.endpoint == endpoint,
        )
    )
    session.commit()
