import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.core import (
    NotificationLog,
    PushSubscription,
    Reminder,
    Routine,
    RoutineStep,
    SystemHeartbeat,
    Todo,
)
from app.services.push import send_push


def _notify(
    session: Session,
    settings: Settings,
    user_id: uuid.UUID,
    kind: str,
    text: str | None,
) -> None:
    subscriptions = session.scalars(
        select(PushSubscription).where(PushSubscription.user_id == user_id)
    )
    delivered = False
    payload = {"title": "Maxi", "body": text or "You have a reminder"}
    for subscription in subscriptions:
        delivered = send_push(session, settings, subscription, payload) or delivered
    session.add(
        NotificationLog(
            user_id=user_id,
            kind=kind,
            status="delivered" if delivered else "failed",
        )
    )


def run_once(session: Session, settings: Settings, now: datetime | None = None) -> None:
    now = now or datetime.now(UTC)
    reminder_rows = session.scalars(
        select(Reminder)
        .where(Reminder.status == "active", Reminder.next_fire_at <= now)
        .with_for_update(skip_locked=True)
    )
    for row in reminder_rows:
        _notify(session, settings, row.user_id, "reminder", None)
        if row.repeat == "none":
            row.status = "done"
        else:
            row.next_fire_at = _next_repeat(row.next_fire_at, row.repeat)

    todo_rows = session.scalars(
        select(Todo)
        .where(
            Todo.completed_at.is_(None),
            Todo.nudges_on.is_(True),
            Todo.due_at.is_not(None),
        )
        .with_for_update(skip_locked=True)
    )
    for todo_row in todo_rows:
        if todo_row.due_at is None:
            continue
        if not todo_row.nudge_24h_sent and todo_row.due_at - timedelta(hours=24) <= now:
            _notify(session, settings, todo_row.user_id, "todo_24h", None)
            todo_row.nudge_24h_sent = True
        if not todo_row.nudge_2h_sent and todo_row.due_at - timedelta(hours=2) <= now:
            _notify(session, settings, todo_row.user_id, "todo_2h", None)
            todo_row.nudge_2h_sent = True

    routine_rows = session.scalars(
        select(RoutineStep)
        .join(Routine, Routine.id == RoutineStep.routine_id)
        .where(Routine.active.is_(True), RoutineStep.next_fire_at <= now)
        .with_for_update(skip_locked=True)
    )
    for step_row in routine_rows:
        routine = session.get(Routine, step_row.routine_id)
        if routine is None:
            continue
        _notify(session, settings, routine.user_id, "routine", None)
        step_row.next_fire_at = _next_routine(step_row.next_fire_at, step_row.days)

    heartbeat = session.get(SystemHeartbeat, "scheduler")
    if heartbeat is None:
        session.add(SystemHeartbeat(component="scheduler", last_seen_at=now))
    else:
        heartbeat.last_seen_at = now
    session.commit()


def _next_repeat(current: datetime, repeat: str) -> datetime:
    if repeat == "daily":
        return current + timedelta(days=1)
    if repeat == "weekdays":
        candidate = current + timedelta(days=1)
        while candidate.weekday() >= 5:
            candidate += timedelta(days=1)
        return candidate
    return current + timedelta(days=7)


def _next_routine(current: datetime, days: list[int]) -> datetime:
    candidate = current + timedelta(days=1)
    for _ in range(8):
        day = (candidate.weekday() + 1) % 7
        if day in days:
            return candidate
        candidate += timedelta(days=1)
    return candidate
