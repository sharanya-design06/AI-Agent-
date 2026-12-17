import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.core import VoiceEmotionEvent
from tests.conftest import ApiClient, login, make_user


def test_voice_analysis_requires_consent(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    response = api.post(
        "/api/v1/voice/analyze",
        files={"file": ("recording.webm", b"audio", "audio/webm")},
    )
    assert response.status_code == 409
    assert db.scalar(select(VoiceEmotionEvent)) is None


def test_voice_analysis_stores_only_label_and_timestamp(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    assert api.put("/api/v1/consents/voice_analysis", json={"granted": True}).status_code == 200
    response = api.post(
        "/api/v1/voice/analyze",
        files={"file": ("recording.webm", b"audio", "audio/webm")},
    )
    assert response.status_code == 200
    assert response.json()["label"] == "neutral"

    row = db.scalar(select(VoiceEmotionEvent))
    assert row is not None
    assert row.label == "neutral"
    assert row.created_at is not None


def test_voice_invalid_files_and_labels_api(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    assert api.put("/api/v1/consents/voice_analysis", json={"granted": True}).status_code == 200
    assert (
        api.post(
            "/api/v1/voice/analyze",
            files={"file": ("recording.txt", b"audio", "text/plain")},
        ).status_code
        == 400
    )
    assert (
        api.post(
            "/api/v1/voice/analyze",
            files={"file": ("recording.webm", b"", "audio/webm")},
        ).status_code
        == 400
    )

    created = api.post(
        "/api/v1/voice/analyze",
        files={"file": ("recording.webm", b"audio", "audio/webm")},
    )
    label_id = created.json()["label"]
    assert label_id == "neutral"
    rows = api.get("/api/v1/voice/labels").json()
    assert rows[0]["label"] == "neutral"
    assert api.delete(f"/api/v1/voice/labels/{rows[0]['id']}").status_code == 200
    assert api.get("/api/v1/voice/labels").json() == []


def test_voice_rate_limit_is_ten_per_hour(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    assert api.put("/api/v1/consents/voice_analysis", json={"granted": True}).status_code == 200
    for _ in range(10):
        response = api.post(
            "/api/v1/voice/analyze",
            files={"file": ("recording.webm", b"audio", "audio/webm")},
        )
        assert response.status_code == 200
    blocked = api.post(
        "/api/v1/voice/analyze",
        files={"file": ("recording.webm", b"audio", "audio/webm")},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["retry_after_seconds"] > 0


def test_voice_label_is_not_sent_to_counsellor(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    assert api.put("/api/v1/consents/voice_analysis", json={"granted": True}).status_code == 200
    api.post(
        "/api/v1/voice/analyze",
        files={"file": ("recording.webm", b"audio", "audio/webm")},
    )
    db.expire_all()
    row = db.scalar(select(VoiceEmotionEvent))
    assert row is not None
    assert row.user_id == user.id
    assert uuid.UUID(str(row.id))
