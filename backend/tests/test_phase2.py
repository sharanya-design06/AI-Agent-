import uuid
from datetime import UTC, datetime, timedelta

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.core import (
    CompanionMemory,
    ConsentRecord,
    Exercise,
    PushSubscription,
    SharingGrant,
    TrustedContact,
)
from app.models.enums import Role
from app.schemas.core import (
    ChatMessageIn,
    ConsentChangeIn,
    ExerciseContentIn,
    JournalEntryIn,
    MemoryNoteIn,
    MoodCheckinIn,
    ReminderIn,
    RoutineIn,
    SharingGrantIn,
    TodoIn,
    TrustedContactIn,
    VoiceAnalysisIn,
)
from tests.conftest import ApiClient, crypto_for, login, make_user


def test_phase2_migration_seeds_exercises(db: Session) -> None:
    exercises = db.scalars(select(Exercise).order_by(Exercise.position)).all()
    assert [row.title for row in exercises] == [
        "Box breathing 4-4-4-4",
        "4-7-8 breathing",
        "Simple 4-6 breathing",
        "5-4-3-2-1 grounding",
    ]


def test_consent_catalogue_and_append_only_changes(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200

    response = api.get("/api/v1/consents")
    assert response.status_code == 200
    consents = {row["key"]: row for row in response.json()}
    assert consents["core_processing"]["granted"] is True
    assert consents["core_processing"]["required"] is True
    assert consents["ai_chat"]["granted"] is False

    assert api.put("/api/v1/consents/ai_chat", json={"granted": True}).status_code == 200
    assert api.put("/api/v1/consents/ai_chat", json={"granted": False}).status_code == 200
    assert api.put("/api/v1/consents/core_processing", json={"granted": False}).status_code == 400

    rows = db.scalars(
        select(ConsentRecord)
        .where(ConsentRecord.user_id == user.id, ConsentRecord.key == "ai_chat")
        .order_by(ConsentRecord.created_at)
    ).all()
    assert [row.granted for row in rows] == [True, False]


def test_consent_effects_delete_push_and_revoke_sharing(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    counsellor = make_user(db, role=Role.COUNSELLOR)
    db.add(
        PushSubscription(
            user_id=user.id,
            endpoint="https://push.example/sub",
            p256dh="key",
            auth="auth",
        )
    )
    db.flush()
    push_id = db.scalar(select(PushSubscription.id))
    assert push_id is not None
    grant = SharingGrant(
        user_id=user.id,
        counsellor_id=counsellor.id,
        window="30d",
    )
    db.add(grant)
    db.commit()
    assert login(api, user.email).status_code == 200

    assert api.put("/api/v1/consents/push_notifications", json={"granted": True}).status_code == 200
    assert (
        api.put("/api/v1/consents/push_notifications", json={"granted": False}).status_code == 200
    )
    assert api.put("/api/v1/consents/counsellor_sharing", json={"granted": True}).status_code == 200
    assert (
        api.put("/api/v1/consents/counsellor_sharing", json={"granted": False}).status_code == 200
    )

    db.expire_all()
    assert db.get(PushSubscription, push_id) is None
    revoked = db.get(SharingGrant, grant.id)
    assert revoked is not None
    assert revoked.revoked_at is not None


def test_trusted_contact_is_normalised_and_encrypted(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    response = api.put(
        "/api/v1/trusted-contact",
        json={"name": "Asha", "phone": "9876543210", "relationship": "Sister"},
    )
    assert response.status_code == 200
    assert response.json() == {
        "name": "Asha",
        "phone": "+919876543210",
        "relationship": "Sister",
    }

    db.expire_all()
    row = db.get(TrustedContact, user.id)
    assert row is not None
    assert row.name != b"Asha"
    assert row.phone != b"+919876543210"
    assert api.get("/api/v1/trusted-contact").json()["phone"] == "+919876543210"


def test_memory_is_owned_and_deletable(api: ApiClient, db: Session) -> None:
    owner = make_user(db)
    other = make_user(db)
    crypto = crypto_for(db)
    memory = CompanionMemory(
        user_id=owner.id,
        category="coping",
        note=crypto.encrypt_field(
            owner.id, "companion_memory", "note", uuid.uuid4(), "Prefers breathing"
        ),
    )
    db.add(memory)
    db.flush()
    memory.note = crypto.encrypt_field(
        owner.id, "companion_memory", "note", memory.id, "Prefers breathing"
    )
    db.commit()
    assert login(api, other.email).status_code == 200
    assert api.delete(f"/api/v1/companion/memory/{memory.id}").status_code == 404

    assert login(api, owner.email).status_code == 200
    response = api.get("/api/v1/companion/memory")
    assert response.status_code == 200
    assert response.json()[0]["note"] == "Prefers breathing"
    assert api.delete(f"/api/v1/companion/memory/{memory.id}").status_code == 200


def test_phase2_validation_rules() -> None:
    assert TrustedContactIn(name="Asha", phone="9876543210").phone == "+919876543210"
    assert MoodCheckinIn(score=5, tags=["sleep"]).tags == ["sleep"]
    assert RoutineIn(
        name="Morning",
        steps=[{"time_of_day": "07:30", "text": "Water", "days": [1, 2]}],
    ).steps[0].days == [1, 2]
    assert ReminderIn(
        kind="reminder",
        text="Drink water",
        remind_at=datetime.now(UTC) + timedelta(minutes=5),
        repeat="daily",
    )

    for body in (
        {"name": "Asha", "phone": "1234567890"},
        {"score": 6, "tags": []},
    ):
        try:
            if "phone" in body:
                TrustedContactIn.model_validate(body)
            else:
                MoodCheckinIn.model_validate(body)
        except ValidationError:
            pass
        else:
            raise AssertionError("Invalid phase 2 input was accepted")


def test_remaining_phase2_validation_rules() -> None:
    assert ChatMessageIn(content=" hello ", client_msg_id="m1").content == "hello"
    assert JournalEntryIn(title="A", body="Body").body == "Body"
    assert TodoIn(title="Task").priority == "normal"
    assert MemoryNoteIn(category="coping", note="Breathing helps").note == "Breathing helps"
    assert (
        VoiceAnalysisIn(
            duration_seconds=15, size_bytes=2 * 1024 * 1024, mime_type="audio/webm"
        ).duration_seconds
        == 15
    )
    assert SharingGrantIn(counsellor_code="ABCDEFGH", window="30d").window == "30d"
    assert ExerciseContentIn(type="breathing", title="Box", config={}, position=1).title == "Box"
    assert ConsentChangeIn(granted=True).granted is True

    invalid: list[tuple[type[BaseModel], dict[str, object]]] = [
        (ChatMessageIn, {"content": " ", "client_msg_id": "m1"}),
        (JournalEntryIn, {"body": ""}),
        (TodoIn, {"title": ""}),
        (MemoryNoteIn, {"category": "coping", "note": "x" * 201}),
        (VoiceAnalysisIn, {"duration_seconds": 16, "size_bytes": 1, "mime_type": "audio/webm"}),
        (SharingGrantIn, {"counsellor_code": "SHORT", "window": "30d"}),
        (ExerciseContentIn, {"type": "breathing", "title": "", "config": {}, "position": 1}),
        (ConsentChangeIn, {"granted": "maybe"}),
    ]
    for model, body in invalid:
        try:
            model.model_validate(body)
        except ValidationError:
            pass
        else:
            raise AssertionError("Invalid phase 2 input was accepted")
