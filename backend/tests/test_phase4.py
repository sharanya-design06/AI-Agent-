import uuid

from sqlalchemy.orm import Session

from app.models.core import (
    CounsellorProfile,
    JournalEntry,
    MoodCheckin,
)
from app.models.enums import Role
from tests.conftest import (
    ApiClient,
    login,
    login_admin,
    make_staff,
    make_user,
)


def test_mood_create_list_trends_and_delete(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    assert login(api, user.email).status_code == 200
    response = api.post(
        "/api/v1/mood",
        json={"score": 4, "tags": ["sleep"], "note": "A calm day"},
    )
    assert response.status_code == 200
    mood_id = response.json()["id"]
    rows = api.get("/api/v1/mood?days=30").json()
    assert rows[0]["note"] == "A calm day"
    assert api.get("/api/v1/mood/trends?range=30").json()[0]["average"] == 4

    db.expire_all()
    row = db.get(MoodCheckin, uuid.UUID(mood_id))
    assert row is not None
    assert row.note != b"A calm day"
    assert api.delete(f"/api/v1/mood/{mood_id}").status_code == 200


def test_journal_encryption_search_and_cross_user_ownership(api: ApiClient, db: Session) -> None:
    owner = make_user(db)
    other = make_user(db)
    assert login(api, owner.email).status_code == 200
    response = api.post(
        "/api/v1/journal",
        json={"title": "Private", "body": "A secret sentence"},
    )
    assert response.status_code == 200
    entry_id = response.json()["id"]
    assert api.get("/api/v1/journal?q=secret").json()[0]["body"] == "A secret sentence"

    db.expire_all()
    row = db.get(JournalEntry, uuid.UUID(entry_id))
    assert row is not None
    assert row.body != b"A secret sentence"

    assert login(api, other.email).status_code == 200
    assert api.get(f"/api/v1/journal/{entry_id}").status_code == 404
    assert (
        api.put(
            f"/api/v1/journal/{entry_id}",
            json={"body": "Not mine"},
        ).status_code
        == 404
    )


def test_counsellor_sharing_grant_and_mood_summary(api: ApiClient, db: Session) -> None:
    user = make_user(db)
    counsellor, secret = make_staff(db, role=Role.COUNSELLOR)
    db.add(
        CounsellorProfile(
            user_id=counsellor.id,
            display_name="Priya",
            share_code="ABCDEFGH",
        )
    )
    db.commit()
    assert login(api, user.email).status_code == 200
    assert api.put("/api/v1/consents/counsellor_sharing", json={"granted": True}).status_code == 200
    grant = api.post(
        "/api/v1/sharing/grants",
        json={"counsellor_code": "ABCDEFGH", "window": "30d"},
    )
    assert grant.status_code == 200
    grant_id = grant.json()["id"]
    assert api.post("/api/v1/mood", json={"score": 3, "tags": []}).status_code == 200

    assert login_admin(api, counsellor, secret).status_code == 200
    clients = api.get("/api/v1/counsellor/clients")
    assert clients.status_code == 200
    assert clients.json()[0]["grant_id"] == grant_id
    summary = api.get(f"/api/v1/counsellor/clients/{grant_id}/mood-summary")
    assert summary.status_code == 200
    assert summary.json()["check_in_count"] == 1

    assert login(api, user.email).status_code == 200
    assert api.delete(f"/api/v1/sharing/grants/{grant_id}").status_code == 200
    assert login_admin(api, counsellor, secret).status_code == 200
    assert api.get(f"/api/v1/counsellor/clients/{grant_id}/mood-summary").status_code == 403


def test_admin_accounts_metrics_and_exercise_content(api: ApiClient, db: Session) -> None:
    admin, secret = make_staff(db, role=Role.ADMIN)
    for _ in range(5):
        make_user(db)
    assert login_admin(api, admin, secret).status_code == 200

    accounts = api.get("/api/v1/admin/accounts")
    assert accounts.status_code == 200
    assert len(accounts.json()) >= 6
    assert all("@@" not in row["email"] for row in accounts.json())

    metrics = api.get("/api/v1/admin/metrics")
    assert metrics.status_code == 200
    assert metrics.json()["accounts_by_status"]["active"] == "<10"

    exercise = api.post(
        "/api/v1/admin/content/exercises",
        json={
            "type": "breathing",
            "title": "Test breathing",
            "config": {"phases": []},
            "active": True,
            "position": 99,
        },
    )
    assert exercise.status_code == 200
    exercise_id = exercise.json()["id"]
    updated = api.patch(
        f"/api/v1/admin/content/exercises/{exercise_id}",
        json={
            "type": "breathing",
            "title": "Test breathing edited",
            "config": {"phases": []},
            "active": True,
            "position": 99,
        },
    )
    assert updated.status_code == 200
    assert updated.json()["version"] == 2


def test_counsellor_share_code_rotation(api: ApiClient, db: Session) -> None:
    counsellor, secret = make_staff(db, role=Role.COUNSELLOR)
    db.add(
        CounsellorProfile(
            user_id=counsellor.id,
            display_name="Counsellor",
            share_code="ABCDEFGH",
        )
    )
    db.commit()
    assert login_admin(api, counsellor, secret).status_code == 200
    response = api.post("/api/v1/counsellor/share-code/rotate")
    assert response.status_code == 200
    assert response.json()["share_code"] != "ABCDEFGH"
