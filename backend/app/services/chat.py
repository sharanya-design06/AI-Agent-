import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agent.lyzr_client import LyzrClient, LyzrUnavailable
from app.agent.tool_schemas import (
    STATE_CHANGING_TOOLS,
    TOOL_SCHEMAS,
    ToolCall,
    validate_tool_call,
)
from app.core.crypto import FieldCrypto
from app.core.errors import ApiError
from app.core.security import target_hash
from app.models.core import (
    AgentProposal,
    ChatMessage,
    CompanionMemory,
    CrisisEvent,
    MoodCheckin,
    Reminder,
    Routine,
    RoutineStep,
    Todo,
)
from app.models.enums import AuditEvent
from app.models.user import Profile
from app.safety.crisis_gate import crisis_triggered
from app.safety.output_check import SAFE_REPLY, output_is_safe
from app.safety.privacy_filter import filter_privacy
from app.safety.scope_check import SCOPE_REPLY, scope_triggered
from app.schemas.core import ChatMessageIn
from app.services import privacy
from app.services.audit import log_event

CRISIS_REPLY = (
    "You matter, and help is available right now. Please reach out to Tele-MANAS 14416 or 112."
)
FALLBACK_REPLY = (
    "I’m sorry, I’m having trouble responding right now. "
    "I’m still here with you. You can try again in a moment."
)
COPING_ACTIONS = {
    "breathing": {"label": "Start breathing", "to": "/coping/breathing"},
    "grounding": {"label": "Start grounding", "to": "/coping/grounding"},
    "journal": {"label": "Open journal", "to": "/journal/new"},
    "walk": {"label": "Take a short walk", "to": "/home"},
    "water": {"label": "Have some water", "to": "/home"},
    "break": {"label": "Take a short break", "to": "/home"},
}


def _decrypt(
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    row: ChatMessage,
) -> str:
    return crypto.decrypt_field(user_id, "chat_messages", "content", row.id, row.content)


def _store_chat(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    client_msg_id: str,
    filtered_content: str,
    reply: str,
) -> None:
    user_row = ChatMessage(
        user_id=user_id,
        client_msg_id=client_msg_id,
        role="user",
        content=b"",
    )
    assistant_row = ChatMessage(
        user_id=user_id,
        client_msg_id=client_msg_id,
        role="assistant",
        content=b"",
    )
    session.add_all([user_row, assistant_row])
    session.flush()
    user_row.content = crypto.encrypt_field(
        user_id, "chat_messages", "content", user_row.id, filtered_content
    )
    assistant_row.content = crypto.encrypt_field(
        user_id, "chat_messages", "content", assistant_row.id, reply
    )
    session.commit()


def _latest_memory(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
) -> list[dict[str, str]]:
    rows = session.scalars(
        select(CompanionMemory)
        .where(CompanionMemory.user_id == user_id)
        .order_by(CompanionMemory.created_at.desc())
        .limit(5)
    )
    return [
        {
            "category": row.category,
            "note": crypto.decrypt_field(user_id, "companion_memory", "note", row.id, row.note),
        }
        for row in rows
    ]


def _recent_messages(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
) -> list[dict[str, str]]:
    rows = session.scalars(
        select(ChatMessage)
        .where(ChatMessage.user_id == user_id, ChatMessage.role == "user")
        .order_by(ChatMessage.created_at.desc())
        .limit(10)
    )
    result = [{"role": row.role, "content": _decrypt(crypto, user_id, row)} for row in rows]
    return list(reversed(result))


def _consent_active(session: Session, user_id: uuid.UUID, key: str) -> bool:
    return any(
        item["key"] == key and item["granted"] for item in privacy.list_consents(session, user_id)
    )


def _lyzr_payload(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    filtered: str,
) -> dict[str, Any]:
    profile = session.get(Profile, user_id)
    timezone = profile.timezone if profile else "Asia/Kolkata"
    local_time = datetime.now(ZoneInfo(timezone)).isoformat()
    mood = session.scalar(
        select(MoodCheckin)
        .where(MoodCheckin.user_id == user_id)
        .order_by(MoodCheckin.created_at.desc())
        .limit(1)
    )
    mood_label = None
    if mood is not None and _consent_active(session, user_id, "mood_insights"):
        mood_label = str(mood.score)
    return {
        "user_ref": target_hash(user_id),
        "message": filtered,
        "recent_messages": _recent_messages(session, crypto, user_id),
        "memory": _latest_memory(session, crypto, user_id),
        "mood_label": mood_label,
        "local_time": local_time,
        "tools": sorted(TOOL_SCHEMAS),
    }


def _parse_agent_response(result: dict[str, Any]) -> tuple[str, list[ToolCall]]:
    payload = result
    response = result.get("response")
    if isinstance(response, str):
        try:
            decoded = json.loads(response)
        except json.JSONDecodeError:
            decoded = None
        if isinstance(decoded, dict):
            payload = decoded

    reply = _response_text(payload)
    if not isinstance(reply, str):
        raise LyzrUnavailable()
    calls: list[ToolCall] = []
    raw_calls = payload.get("tool_calls", [])
    if not isinstance(raw_calls, list):
        raise LyzrUnavailable()
    for raw in raw_calls[:2]:
        try:
            calls.append(ToolCall.model_validate(raw))
        except ValidationError:
            continue
    return reply, calls


def _response_text(result: dict[str, Any]) -> str | None:
    for key in ("reply", "text", "content", "response", "message"):
        value = result.get(key)
        if isinstance(value, str):
            return value
        if isinstance(value, dict):
            for nested in ("reply", "text", "content", "response", "message"):
                nested_value = value.get(nested)
                if isinstance(nested_value, str):
                    return nested_value
    data = result.get("data")
    if isinstance(data, dict):
        return _response_text(data)
    return None


def _proposal(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    tool: str,
    arguments: BaseModel,
) -> str:
    row = AgentProposal(
        user_id=user_id,
        tool=tool,
        args=b"",
        status="pending",
        expires_at=datetime.now(UTC) + timedelta(hours=24),
    )
    session.add(row)
    session.flush()
    row.args = crypto.encrypt_field(
        user_id,
        "agent_proposals",
        "args",
        row.id,
        json.dumps(arguments.model_dump(mode="json"), separators=(",", ":")),
    )
    session.commit()
    return str(row.id)


def _card_for_tool(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    call: ToolCall,
    validated: BaseModel,
) -> tuple[dict[str, Any], str]:
    name = call.name
    args = validated.model_dump(mode="json")
    if name == "set_companion_action":
        return {}, str(args["action"])
    if name == "suggest_coping_step":
        step = str(args["step"])
        return {
            "kind": "suggestion",
            "title": "A small next step",
            "body": "Would this help right now?",
            "action": COPING_ACTIONS[step],
        }, "encourage"
    if name == "start_breathing":
        pattern = str(args["pattern"])
        minutes = int(args["minutes"])
        return {
            "kind": "suggestion",
            "title": "Try guided breathing",
            "body": f"{pattern} · {minutes} minute(s)",
            "action": {
                "label": "Start breathing",
                "to": f"/coping/breathing?preset={pattern}&minutes={minutes}",
            },
        }, "guide_breathing"
    if name == "start_grounding":
        return {
            "kind": "suggestion",
            "title": "Try grounding together",
            "body": "A gentle 5-4-3-2-1 exercise.",
            "action": {"label": "Start grounding", "to": "/coping/grounding"},
        }, "comfort"
    if name == "remember_note":
        count = session.scalar(
            select(func.count())
            .select_from(CompanionMemory)
            .where(CompanionMemory.user_id == user_id)
        )
        if count is not None and count < 50:
            row = CompanionMemory(
                user_id=user_id,
                category=str(args["category"]),
                note=b"",
            )
            session.add(row)
            session.flush()
            row.note = crypto.encrypt_field(
                user_id,
                "companion_memory",
                "note",
                row.id,
                str(args["note"]),
            )
            session.commit()
        return {
            "kind": "suggestion",
            "title": "Memory updated",
            "body": "Maxi learned this and you can remove it in the Privacy centre.",
        }, "encourage"

    proposal_id = _proposal(session, crypto, user_id, name, validated)
    summaries = {
        "create_reminder": lambda: f"{args['text']} · {args['remind_at']}",
        "create_todo": lambda: str(args["title"]),
        "log_mood": lambda: f"Mood score {args['score']}",
        "propose_routine_change": lambda: f"Update routine {args['routine_id']}",
    }
    return {
        "kind": "proposal",
        "title": "Confirm this action?",
        "body": "Nothing is saved until you confirm.",
        "proposal": {"summary": summaries[name]()},
        "proposal_id": proposal_id,
    }, "encourage"


def send_message(
    session: Session,
    crypto: FieldCrypto,
    client: LyzrClient,
    user_id: uuid.UUID,
    actor_role: str,
    body: ChatMessageIn,
) -> dict[str, Any]:
    existing = session.scalar(
        select(ChatMessage).where(
            ChatMessage.user_id == user_id,
            ChatMessage.client_msg_id == body.client_msg_id,
            ChatMessage.role == "assistant",
        )
    )
    if existing is not None:
        return {
            "type": "reply",
            "reply": _decrypt(crypto, user_id, existing),
            "companion_action": "encourage",
            "cards": [],
        }

    filtered = filter_privacy(body.content)
    if crisis_triggered(filtered):
        session.add(CrisisEvent())
        session.commit()
        trusted = privacy.get_trusted_contact(session, crypto, user_id)
        return {
            "type": "crisis",
            "reply": CRISIS_REPLY,
            "companion_action": "comfort",
            "cards": [
                {
                    "kind": "crisis",
                    "title": "You matter, and help is available right now",
                    "body": "Please reach out to someone who can support you right now.",
                    "trusted_contact": trusted,
                }
            ],
        }

    if not _consent_active(session, user_id, "ai_chat"):
        raise ApiError(409, "CONSENT_REQUIRED", "AI chat is switched off.")

    if scope_triggered(filtered):
        reply = SCOPE_REPLY
        _store_chat(session, crypto, user_id, body.client_msg_id, filtered, reply)
        return {
            "type": "reply",
            "reply": reply,
            "companion_action": "comfort",
            "cards": [],
        }

    payload = _lyzr_payload(session, crypto, user_id, filtered)
    fallback = False
    try:
        result = client.call(payload)
        reply, calls = _parse_agent_response(result)
    except (LyzrUnavailable, ValidationError):
        reply = FALLBACK_REPLY
        calls = []
        fallback = True

    if not output_is_safe(reply):
        reply = SAFE_REPLY
        calls = []

    cards: list[dict[str, Any]] = []
    action = "comfort" if fallback else "encourage"
    for call in calls:
        try:
            validated = validate_tool_call(call)
        except (ValueError, ValidationError):
            log_event(
                session,
                AuditEvent.TOOL_REJECTED,
                actor_id=user_id,
                actor_role=actor_role,
                meta={"tool": call.name},
            )
            continue
        card, tool_action = _card_for_tool(session, crypto, user_id, call, validated)
        action = tool_action
        if card:
            cards.append(card)

    _store_chat(session, crypto, user_id, body.client_msg_id, filtered, reply)
    return {
        "type": "reply",
        "reply": reply,
        "companion_action": action,
        "cards": cards,
    }


def list_messages(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    limit: int,
    before: datetime | None,
) -> list[dict[str, Any]]:
    statement = (
        select(ChatMessage)
        .where(ChatMessage.user_id == user_id)
        .order_by(ChatMessage.created_at.desc())
        .limit(limit)
    )
    if before is not None:
        statement = statement.where(ChatMessage.created_at < before)
    rows = session.scalars(statement)
    return [
        {
            "id": str(row.id),
            "role": row.role,
            "content": _decrypt(crypto, user_id, row),
            "created_at": row.created_at,
        }
        for row in rows
    ]


def delete_message(session: Session, user_id: uuid.UUID, message_id: uuid.UUID) -> None:
    row = session.get(ChatMessage, message_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    session.delete(row)
    session.commit()


def clear_messages(session: Session, user_id: uuid.UUID) -> None:
    session.query(ChatMessage).filter(ChatMessage.user_id == user_id).delete()
    session.commit()


def confirm_proposal(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    proposal_id: uuid.UUID,
) -> dict[str, Any]:
    row = session.get(AgentProposal, proposal_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    if row.status != "pending" or row.expires_at <= datetime.now(UTC):
        raise ApiError(409, "CONFLICT", "This proposal has expired.")
    try:
        args = json.loads(
            crypto.decrypt_field(user_id, "agent_proposals", "args", row.id, row.args)
        )
        validated = TOOL_SCHEMAS[row.tool].model_validate(args)
    except (KeyError, json.JSONDecodeError, ValidationError, ValueError):
        row.status = "dismissed"
        session.commit()
        raise ApiError(422, "UNPROCESSABLE", "The proposal is no longer valid.") from None

    result = _execute_tool(session, crypto, user_id, row.tool, validated)
    row.status = "confirmed"
    session.commit()
    return result


def dismiss_proposal(session: Session, user_id: uuid.UUID, proposal_id: uuid.UUID) -> None:
    row = session.get(AgentProposal, proposal_id)
    if row is None or row.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    if row.status != "pending":
        raise ApiError(409, "CONFLICT", "This proposal is no longer pending.")
    row.status = "dismissed"
    session.commit()


def _execute_tool(
    session: Session,
    crypto: FieldCrypto,
    user_id: uuid.UUID,
    tool: str,
    validated: BaseModel,
) -> dict[str, Any]:
    if tool not in STATE_CHANGING_TOOLS:
        raise ApiError(422, "UNPROCESSABLE", "This tool cannot be confirmed.")
    args = validated.model_dump(mode="json")

    if tool == "create_reminder":
        active = session.scalar(
            select(func.count())
            .select_from(Reminder)
            .where(
                Reminder.user_id == user_id,
                Reminder.status == "active",
            )
        )
        if active is not None and active >= 100:
            raise ApiError(409, "CONFLICT", "The active reminder limit was reached.")
        remind_at = datetime.fromisoformat(str(args["remind_at"]))
        row = Reminder(
            user_id=user_id,
            kind=str(args["kind"]),
            text=b"",
            remind_at=remind_at,
            repeat=str(args["repeat"]),
            next_fire_at=remind_at,
            status="active",
        )
        session.add(row)
        session.flush()
        row.text = crypto.encrypt_field(user_id, "reminders", "text", row.id, str(args["text"]))
        session.commit()
        return {"id": str(row.id), "kind": row.kind, "remind_at": row.remind_at}

    if tool == "create_todo":
        open_count = session.scalar(
            select(func.count())
            .select_from(Todo)
            .where(
                Todo.user_id == user_id,
                Todo.completed_at.is_(None),
            )
        )
        if open_count is not None and open_count >= 500:
            raise ApiError(409, "CONFLICT", "The open to-do limit was reached.")
        due_at = datetime.fromisoformat(str(args["due_at"])) if args["due_at"] else None
        todo_row = Todo(
            user_id=user_id,
            title=b"",
            notes=None,
            due_at=due_at,
            priority=str(args["priority"]),
            nudges_on=True,
        )
        session.add(todo_row)
        session.flush()
        todo_row.title = crypto.encrypt_field(
            user_id, "todos", "title", todo_row.id, str(args["title"])
        )
        session.commit()
        return {
            "id": str(todo_row.id),
            "title": args["title"],
            "priority": todo_row.priority,
        }

    if tool == "log_mood":
        profile = session.get(Profile, user_id)
        timezone = profile.timezone if profile else "Asia/Kolkata"
        local_start = datetime.now(ZoneInfo(timezone)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        start_utc = local_start.astimezone(UTC)
        count = session.scalar(
            select(func.count())
            .select_from(MoodCheckin)
            .where(
                MoodCheckin.user_id == user_id,
                MoodCheckin.created_at >= start_utc,
            )
        )
        if count is not None and count >= 5:
            raise ApiError(409, "CONFLICT", "The daily mood limit was reached.")
        mood_row = MoodCheckin(
            user_id=user_id,
            score=int(args["score"]),
            tags=list(args["tags"]),
            note=None,
        )
        session.add(mood_row)
        session.commit()
        return {"id": str(mood_row.id), "score": mood_row.score, "tags": mood_row.tags}

    routine_id = uuid.UUID(str(args["routine_id"]))
    routine = session.get(Routine, routine_id)
    if routine is None or routine.user_id != user_id:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    count = session.scalar(
        select(func.count()).select_from(RoutineStep).where(RoutineStep.routine_id == routine.id)
    )
    if count is not None and count >= 20:
        raise ApiError(409, "CONFLICT", "The routine step limit was reached.")
    step = args["step"]
    if not isinstance(step, dict):
        raise ApiError(422, "UNPROCESSABLE", "The routine step is invalid.")
    next_fire_at = _next_routine_fire(
        session,
        user_id,
        str(step["time_of_day"]),
        list(step["days"]),
    )
    step_row = RoutineStep(
        routine_id=routine.id,
        time_of_day=str(step["time_of_day"]),
        days=list(step["days"]),
        text=b"",
        position=count or 0,
        next_fire_at=next_fire_at,
    )
    session.add(step_row)
    session.flush()
    step_row.text = crypto.encrypt_field(
        user_id, "routine_steps", "text", step_row.id, str(step["text"])
    )
    session.commit()
    return {"id": str(step_row.id), "routine_id": str(routine.id)}


def _next_routine_fire(
    session: Session,
    user_id: uuid.UUID,
    time_of_day: str,
    days: list[int],
) -> datetime:
    profile = session.get(Profile, user_id)
    timezone = profile.timezone if profile else "Asia/Kolkata"
    local_now = datetime.now(ZoneInfo(timezone))
    hour, minute = (int(part) for part in time_of_day.split(":"))
    for offset in range(8):
        candidate = (local_now + timedelta(days=offset)).replace(
            hour=hour, minute=minute, second=0, microsecond=0
        )
        spec_day = (candidate.weekday() + 1) % 7
        if spec_day in days and (offset > 0 or candidate > local_now):
            return candidate.astimezone(UTC)
    raise ApiError(422, "UNPROCESSABLE", "No valid routine day was provided.")
