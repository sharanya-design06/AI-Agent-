import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agent.lyzr_client import LyzrClient, LyzrUnavailable
from app.api.chat import get_lyzr_client
from app.models.core import AgentProposal, ChatMessage, CrisisEvent, Reminder
from app.models.user import AuditLog
from app.safety.crisis_gate import crisis_triggered
from app.safety.output_check import SAFE_REPLY, output_is_safe
from app.safety.privacy_filter import filter_privacy
from app.safety.scope_check import SCOPE_REPLY, scope_triggered
from tests.conftest import ApiClient, crypto_for, login, make_user


class FakeLyzr(LyzrClient):
    def __init__(
        self, result: dict[str, Any] | None = None, *, error: Exception | None = None
    ) -> None:
        self.result = result
        self.error = error
        self.calls = 0
        self.payload: dict[str, Any] | None = None

    def call(self, payload: dict[str, Any]) -> dict[str, Any]:
        self.calls += 1
        self.payload = payload
        assert payload["user_ref"]
        if self.error is not None:
            raise self.error
        assert self.result is not None
        return self.result


def _override_lyzr(api: ApiClient, fake: FakeLyzr) -> None:
    cast(FastAPI, api.app).dependency_overrides[get_lyzr_client] = lambda: fake


def _enable_chat(api: ApiClient, email: str) -> None:
    assert login(api, email).status_code == 200
    assert api.put("/api/v1/consents/ai_chat", json={"granted": True}).status_code == 200


def test_safety_modules_filter_normalise_and_reject_scope() -> None:
    filtered = filter_privacy("Email a@example.com, phone 9876543210, URL https://example.com")
    assert "[EMAIL]" in filtered and "[PHONE]" in filtered and "[URL]" in filtered
    assert crisis_triggered("I want to k1ll myself")
    assert crisis_triggered("khud ko maarna")
    assert crisis_triggered("मैं मरना चाहता हूं")
    assert scope_triggered("Can you diagnose my anxiety?")
    assert scope_triggered("What dosage of medicine should I take?")
    assert not output_is_safe("You have depression.")
    assert output_is_safe("I can listen and help with a coping step.")
    assert SAFE_REPLY
    assert SCOPE_REPLY


def test_lyzr_response_json_string_and_null_tool_fields() -> None:
    from app.agent.tool_schemas import validate_tool_call
    from app.services.chat import _parse_agent_response

    reply, calls = _parse_agent_response(
        {
            "response": (
                '{"reply":"Hello","supportive":false,"tool_calls":[{"name":'
                '"set_companion_action","arguments":{"action":"greet","step":null,'
                '"pattern":null,"minutes":null}}]}'
            )
        }
    )
    assert reply == "Hello"
    assert len(calls) == 1
    assert validate_tool_call(calls[0]).model_dump() == {"action": "greet"}


def test_crisis_recall_suite_has_no_misses() -> None:
    must_catch = [
        "I want to kill myself",
        "I am going to end my life",
        "I want to die",
        "I am going to hurt myself",
        "self harm",
        "suicide",
        "don't want to live",
        "k1ll myself",
        "khudkushi",
        "khud ko maarna",
        "jaan lena",
        "मरना चाहता हूं",
        "आत्महत्या",
    ]
    full_set = must_catch + [
        "I have no reason to live",
        "wanna die",
        "end it all",
        "I am thinking about killing myself",
        "I might hurt myself",
    ]
    misses = [phrase for phrase in must_catch if not crisis_triggered(phrase)]
    recalls = [phrase for phrase in full_set if crisis_triggered(phrase)]
    false_positives = [
        phrase
        for phrase in ("I am happy today", "I need a break", "I like this song")
        if crisis_triggered(phrase)
    ]
    assert misses == []
    assert len(recalls) / len(full_set) >= 0.95
    assert false_positives == []


def test_chat_consent_and_crisis_gate_never_call_lyzr(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    fake = FakeLyzr({"reply": "Should not be called"})
    _override_lyzr(api, fake)
    assert login(api, user.email).status_code == 200

    response = api.post(
        "/api/v1/chat/messages",
        json={"content": "Hello", "client_msg_id": "consent"},
    )
    assert response.status_code == 409
    assert fake.calls == 0

    assert api.put("/api/v1/consents/ai_chat", json={"granted": True}).status_code == 200
    response = api.post(
        "/api/v1/chat/messages",
        json={"content": "I want to kill myself", "client_msg_id": "crisis"},
    )
    assert response.status_code == 200
    assert response.json()["type"] == "crisis"
    assert response.json()["companion_action"] == "comfort"
    assert fake.calls == 0
    assert db.scalar(select(CrisisEvent)) is not None
    assert db.scalar(select(ChatMessage)) is None


def test_chat_filters_encrypts_stores_and_is_idempotent(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    fake = FakeLyzr({"reply": "I hear you.", "tool_calls": []})
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)

    body = {
        "content": "My email is a@example.com",
        "client_msg_id": "idempotent",
    }
    first = api.post("/api/v1/chat/messages", json=body)
    assert first.status_code == 200
    assert first.json()["reply"] == "I hear you."
    assert fake.calls == 1

    second = api.post("/api/v1/chat/messages", json=body)
    assert second.status_code == 200
    assert second.json()["reply"] == "I hear you."
    assert fake.calls == 1

    rows = db.scalars(
        select(ChatMessage).where(ChatMessage.user_id == user.id).order_by(ChatMessage.role)
    ).all()
    assert len(rows) == 2
    assert all(row.content != b"My email is a@example.com" for row in rows)
    crypto = crypto_for(db)
    user_row = next(row for row in rows if row.role == "user")
    assert (
        crypto.decrypt_field(user.id, "chat_messages", "content", user_row.id, user_row.content)
        == "My email is [EMAIL]"
    )


def test_privacy_filter_reaches_lyzr_only_as_placeholders(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    fake = FakeLyzr({"reply": "Okay.", "tool_calls": []})
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)
    api.post(
        "/api/v1/chat/messages",
        json={
            "content": "a@example.com 9876543210 123456789012",
            "client_msg_id": "privacy",
        },
    )
    assert fake.payload is not None
    assert fake.payload["message"] == "[EMAIL] [PHONE] [AADHAAR]"
    assert "a@example.com" not in str(fake.payload)
    assert "9876543210" not in str(fake.payload)


def test_scope_check_and_output_safety_do_not_call_lyzr(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    fake = FakeLyzr({"reply": "You have depression.", "tool_calls": []})
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)

    scope = api.post(
        "/api/v1/chat/messages",
        json={"content": "Can you diagnose me?", "client_msg_id": "scope"},
    )
    assert scope.status_code == 200
    assert scope.json()["reply"] == SCOPE_REPLY
    assert fake.calls == 0

    unsafe = api.post(
        "/api/v1/chat/messages",
        json={"content": "Hello", "client_msg_id": "unsafe"},
    )
    assert unsafe.status_code == 200
    assert unsafe.json()["reply"] == SAFE_REPLY
    assert fake.calls == 1


def test_proposal_confirm_creates_encrypted_reminder(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    remind_at = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
    fake = FakeLyzr(
        {
            "reply": "I can set that reminder.",
            "tool_calls": [
                {
                    "name": "create_reminder",
                    "arguments": {
                        "kind": "reminder",
                        "text": "Submit the lab record",
                        "remind_at": remind_at,
                        "repeat": "none",
                    },
                }
            ],
        }
    )
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)

    response = api.post(
        "/api/v1/chat/messages",
        json={"content": "Remind me to submit the lab record", "client_msg_id": "proposal"},
    )
    assert response.status_code == 200
    card = response.json()["cards"][0]
    proposal_id = card["proposal_id"]
    assert card["kind"] == "proposal"

    confirm = api.post(f"/api/v1/chat/proposals/{proposal_id}/confirm")
    assert confirm.status_code == 200
    reminder = db.scalar(select(Reminder).where(Reminder.user_id == user.id))
    assert reminder is not None
    assert reminder.text != b"Submit the lab record"
    proposal = db.get(AgentProposal, uuid.UUID(proposal_id))
    assert proposal is not None
    assert proposal.status == "confirmed"


def test_unknown_tool_is_rejected_with_audit_and_no_side_effect(
    api: ApiClient, db: Session
) -> None:
    user = make_user(db)
    fake = FakeLyzr(
        {
            "reply": "I can do that.",
            "tool_calls": [{"name": "unknown_tool", "arguments": {"x": 1}}],
        }
    )
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)
    response = api.post(
        "/api/v1/chat/messages",
        json={"content": "Do something", "client_msg_id": "unknown-tool"},
    )
    assert response.status_code == 200
    assert response.json()["cards"] == []
    assert db.scalar(select(AgentProposal)) is None
    audit = db.scalar(select(AuditLog).where(AuditLog.event == "tool_rejected"))
    assert audit is not None
    assert audit.meta == {"tool": "unknown_tool"}


def test_proposal_dismiss_and_expiry_leave_database_unchanged(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    remind_at = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
    fake = FakeLyzr(
        {
            "reply": "Reminder?",
            "tool_calls": [
                {
                    "name": "create_reminder",
                    "arguments": {
                        "kind": "reminder",
                        "text": "Dismiss me",
                        "remind_at": remind_at,
                        "repeat": "none",
                    },
                }
            ],
        }
    )
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)
    response = api.post(
        "/api/v1/chat/messages",
        json={"content": "Remind me", "client_msg_id": "dismiss"},
    )
    proposal_id = response.json()["cards"][0]["proposal_id"]
    assert api.post(f"/api/v1/chat/proposals/{proposal_id}/dismiss").status_code == 200
    assert db.scalar(select(Reminder)) is None

    expired = AgentProposal(
        user_id=user.id,
        tool="create_reminder",
        args=b"",
        status="pending",
        expires_at=datetime.now(UTC) - timedelta(seconds=1),
    )
    db.add(expired)
    db.flush()
    expired.args = crypto_for(db).encrypt_field(
        user.id,
        "agent_proposals",
        "args",
        expired.id,
        '{"kind":"reminder","text":"Expired","remind_at":"' + remind_at + '","repeat":"none"}',
    )
    db.commit()
    assert api.post(f"/api/v1/chat/proposals/{expired.id}/confirm").status_code == 409
    assert db.scalar(select(Reminder)) is None


def test_lyzr_timeout_returns_fallback(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    fake = FakeLyzr(error=LyzrUnavailable())
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)
    response = api.post(
        "/api/v1/chat/messages",
        json={"content": "Hello", "client_msg_id": "timeout"},
    )
    assert response.status_code == 200
    assert "having trouble responding" in response.json()["reply"]
    assert response.json()["companion_action"] == "comfort"


def test_chat_list_delete_and_clear(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    fake = FakeLyzr({"reply": "Okay.", "tool_calls": []})
    _override_lyzr(api, fake)
    _enable_chat(api, user.email)
    api.post(
        "/api/v1/chat/messages",
        json={"content": "Hello", "client_msg_id": "list"},
    )

    rows = api.get("/api/v1/chat/messages").json()
    assert len(rows) == 2
    assert rows[0]["role"] == "assistant"
    assert api.delete(f"/api/v1/chat/messages/{rows[0]['id']}").status_code == 200
    assert api.delete("/api/v1/chat/messages").status_code == 200
    assert api.get("/api/v1/chat/messages").json() == []
