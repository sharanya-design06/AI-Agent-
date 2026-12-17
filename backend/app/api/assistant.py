import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_crypto
from app.core.auth import CurrentUser, require_role
from app.core.config import Settings, get_settings
from app.core.crypto import FieldCrypto
from app.core.db import get_session
from app.models.enums import Role
from app.schemas.assistant import (
    PushSubscriptionIn,
    ReminderIn,
    ReminderOut,
    ReminderParseIn,
    RoutineIn,
    RoutineOut,
    SnoozeIn,
    TodoIn,
    TodoOut,
)
from app.schemas.auth import MessageOut
from app.services import assistant

router = APIRouter(tags=["assistant"])


@router.post("/reminders/parse", response_model=ReminderIn)
def parse_reminder(
    body: ReminderParseIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> ReminderIn:
    return ReminderIn.model_validate(assistant.parse_reminder(session, current.user.id, body))


@router.post("/reminders", response_model=ReminderOut)
def create_reminder(
    body: ReminderIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> ReminderOut:
    return ReminderOut.model_validate(
        assistant.create_reminder(session, crypto, current.user.id, body)
    )


@router.get("/reminders", response_model=list[ReminderOut])
def read_reminders(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> list[ReminderOut]:
    return [
        ReminderOut.model_validate(row)
        for row in assistant.list_reminders(session, crypto, current.user.id)
    ]


@router.put("/reminders/{reminder_id}", response_model=ReminderOut)
def update_reminder(
    reminder_id: uuid.UUID,
    body: ReminderIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> ReminderOut:
    return ReminderOut.model_validate(
        assistant.update_reminder(session, crypto, current.user.id, reminder_id, body)
    )


@router.delete("/reminders/{reminder_id}", response_model=MessageOut)
def delete_reminder(
    reminder_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.delete_reminder(session, current.user.id, reminder_id)
    return MessageOut(message="Reminder deleted")


@router.post("/reminders/{reminder_id}/snooze", response_model=MessageOut)
def snooze_reminder(
    reminder_id: uuid.UUID,
    body: SnoozeIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.snooze_reminder(session, current.user.id, reminder_id, body.minutes)
    return MessageOut(message="Reminder snoozed")


@router.post("/reminders/{reminder_id}/pause", response_model=MessageOut)
def pause_reminder(
    reminder_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.pause_reminder(session, current.user.id, reminder_id)
    return MessageOut(message="Reminder status updated")


@router.post("/reminders/{reminder_id}/dismiss", response_model=MessageOut)
def dismiss_reminder(
    reminder_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.dismiss_reminder(session, current.user.id, reminder_id)
    return MessageOut(message="Reminder dismissed")


@router.post("/todos", response_model=TodoOut)
def create_todo(
    body: TodoIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> TodoOut:
    return TodoOut.model_validate(assistant.create_todo(session, crypto, current.user.id, body))


@router.get("/todos", response_model=list[TodoOut])
def read_todos(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> list[TodoOut]:
    return [
        TodoOut.model_validate(row)
        for row in assistant.list_todos(session, crypto, current.user.id)
    ]


@router.put("/todos/{todo_id}", response_model=TodoOut)
def update_todo(
    todo_id: uuid.UUID,
    body: TodoIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> TodoOut:
    return TodoOut.model_validate(
        assistant.update_todo(session, crypto, current.user.id, todo_id, body)
    )


@router.post("/todos/{todo_id}/complete", response_model=MessageOut)
def complete_todo(
    todo_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.complete_todo(session, current.user.id, todo_id, True)
    return MessageOut(message="To-do completed")


@router.post("/todos/{todo_id}/reopen", response_model=MessageOut)
def reopen_todo(
    todo_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.complete_todo(session, current.user.id, todo_id, False)
    return MessageOut(message="To-do reopened")


@router.delete("/todos/{todo_id}", response_model=MessageOut)
def delete_todo(
    todo_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.delete_todo(session, current.user.id, todo_id)
    return MessageOut(message="To-do deleted")


@router.post("/routines", response_model=RoutineOut)
def create_routine(
    body: RoutineIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> RoutineOut:
    return RoutineOut.model_validate(
        assistant.create_routine(session, crypto, current.user.id, body)
    )


@router.get("/routines", response_model=list[RoutineOut])
def read_routines(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> list[RoutineOut]:
    return [
        RoutineOut.model_validate(row)
        for row in assistant.list_routines(session, crypto, current.user.id)
    ]


@router.put("/routines/{routine_id}", response_model=RoutineOut)
def update_routine(
    routine_id: uuid.UUID,
    body: RoutineIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> RoutineOut:
    return RoutineOut.model_validate(
        assistant.update_routine(session, crypto, current.user.id, routine_id, body)
    )


@router.delete("/routines/{routine_id}", response_model=MessageOut)
def delete_routine(
    routine_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.delete_routine(session, current.user.id, routine_id)
    return MessageOut(message="Routine deleted")


@router.post("/push/subscribe", response_model=MessageOut)
def subscribe_push(
    body: PushSubscriptionIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.subscribe_push(session, current.user.id, body)
    return MessageOut(message="Push subscription saved")


@router.get("/push/public-key", response_model=dict[str, str])
def push_public_key(
    current: CurrentUser = require_role(Role.USER),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    return {"public_key": settings.VAPID_PUBLIC_KEY}


@router.post("/push/unsubscribe", response_model=MessageOut)
def unsubscribe_push(
    body: PushSubscriptionIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    assistant.unsubscribe_push(session, current.user.id, body.endpoint)
    return MessageOut(message="Push subscription removed")
