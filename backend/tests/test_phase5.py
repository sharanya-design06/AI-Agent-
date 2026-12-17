import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.core import Reminder, Routine, RoutineStep, Todo
from app.scheduler.worker import run_once
from tests.conftest import ApiClient, login, make_user


def test_reminder_parser_uses_user_timezone(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    response = api.post(
        "/api/v1/reminders/parse",
        json={"text": "remind me to submit the lab record tomorrow at 6 pm"},
    )
    assert response.status_code == 200
    parsed = response.json()
    assert parsed["text"] == "submit the lab record"
    assert parsed["kind"] == "reminder"
    assert parsed["repeat"] == "none"
    assert parsed["remind_at"].endswith("+05:30")

    response = api.post(
        "/api/v1/reminders/parse",
        json={"text": "gibberish without a time"},
    )
    assert response.status_code == 422


def test_reminder_create_list_update_pause_snooze_and_dismiss(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    remind_at = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
    body = {
        "kind": "reminder",
        "text": "Submit the lab record",
        "remind_at": remind_at,
        "repeat": "none",
    }
    created = api.post("/api/v1/reminders", json=body)
    assert created.status_code == 200
    reminder_id = created.json()["id"]
    assert api.get("/api/v1/reminders").json()[0]["text"] == "Submit the lab record"
    assert api.post(f"/api/v1/reminders/{reminder_id}/pause").status_code == 200
    assert (
        api.post(f"/api/v1/reminders/{reminder_id}/snooze", json={"minutes": 5}).status_code == 200
    )
    assert api.post(f"/api/v1/reminders/{reminder_id}/dismiss").status_code == 200

    db.expire_all()
    row = db.get(Reminder, uuid.UUID(reminder_id))
    assert row is not None
    assert row.status == "done"
    assert row.text != b"Submit the lab record"


def test_todo_create_complete_reopen_and_delete(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    created = api.post(
        "/api/v1/todos",
        json={
            "title": "Finish assignment",
            "notes": "Questions 3-5",
            "priority": "high",
            "nudges_on": True,
        },
    )
    assert created.status_code == 200
    todo_id = created.json()["id"]
    assert api.post(f"/api/v1/todos/{todo_id}/complete").status_code == 200
    assert api.post(f"/api/v1/todos/{todo_id}/reopen").status_code == 200
    assert api.delete(f"/api/v1/todos/{todo_id}").status_code == 200


def test_routine_create_and_delete(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    created = api.post(
        "/api/v1/routines",
        json={
            "name": "Morning reset",
            "active": True,
            "steps": [
                {
                    "time_of_day": "07:30",
                    "text": "Drink water",
                    "days": [1, 3, 5],
                }
            ],
        },
    )
    assert created.status_code == 200
    routine_id = created.json()["id"]
    assert api.get("/api/v1/routines").json()[0]["name"] == "Morning reset"
    assert api.delete(f"/api/v1/routines/{routine_id}").status_code == 200


def test_scheduler_fires_once_reschedules_and_sends_nudges(db: Session) -> None:
    user = make_user(db)
    now = datetime.now(UTC)
    reminder = Reminder(
        user_id=user.id,
        kind="reminder",
        text=b"encrypted",
        remind_at=now - timedelta(minutes=1),
        repeat="daily",
        next_fire_at=now - timedelta(minutes=1),
        status="active",
    )
    todo = Todo(
        user_id=user.id,
        title=b"encrypted",
        due_at=now + timedelta(hours=2),
        priority="normal",
        nudges_on=True,
    )
    routine = Routine(user_id=user.id, name=b"encrypted", active=True)
    db.add_all([reminder, todo, routine])
    db.flush()
    step = RoutineStep(
        routine_id=routine.id,
        time_of_day="07:30",
        days=[1, 3, 5],
        text=b"encrypted",
        position=0,
        next_fire_at=now - timedelta(minutes=1),
    )
    db.add(step)
    db.commit()

    settings = get_settings()
    run_once(db, settings, now)
    db.expire_all()
    reminder_row = db.get(Reminder, reminder.id)
    todo_row = db.get(Todo, todo.id)
    step_row = db.get(RoutineStep, step.id)
    assert reminder_row is not None
    assert todo_row is not None
    assert step_row is not None
    assert reminder_row.next_fire_at > now
    assert todo_row.nudge_2h_sent is True
    assert step_row.next_fire_at > now

    previous = reminder_row.next_fire_at
    run_once(db, settings, now)
    after = db.get(Reminder, reminder.id)
    assert after is not None
    assert after.next_fire_at == previous
