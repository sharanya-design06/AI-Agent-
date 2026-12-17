import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_crypto
from app.core.auth import CurrentUser, require_role
from app.core.crypto import FieldCrypto
from app.core.db import get_session
from app.models.enums import Role
from app.schemas.auth import MessageOut
from app.schemas.core import MoodCheckinIn
from app.schemas.features import (
    CopingSessionIn,
    CopingSessionOut,
    ExerciseOut,
    JournalIn,
    JournalOut,
    MoodInsightsOut,
    MoodOut,
    MoodTrendOut,
    SharingGrantIn,
    SharingGrantOut,
)
from app.services import features

mood_router = APIRouter(prefix="/mood", tags=["mood"])
journal_router = APIRouter(prefix="/journal", tags=["journal"])
exercise_router = APIRouter(prefix="/exercises", tags=["exercises"])
coping_router = APIRouter(prefix="/coping", tags=["coping"])
sharing_router = APIRouter(prefix="/sharing", tags=["sharing"])


@mood_router.post("", response_model=MoodOut)
def create_mood(
    body: MoodCheckinIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> MoodOut:
    return MoodOut.model_validate(features.create_mood(session, crypto, current.user.id, body))


@mood_router.get("", response_model=list[MoodOut])
def read_moods(
    days: int = Query(default=90, ge=1, le=90),
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> list[MoodOut]:
    rows = features.list_moods(session, crypto, current.user.id, days)
    return [MoodOut.model_validate(row) for row in rows]


@mood_router.delete("/{mood_id}", response_model=MessageOut)
def delete_mood(
    mood_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    features.delete_mood(session, current.user.id, mood_id)
    return MessageOut(message="Check-in deleted")


@mood_router.delete("", response_model=MessageOut)
def delete_all_moods(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    features.delete_all_moods(session, current.user.id)
    return MessageOut(message="Check-ins deleted")


@mood_router.get("/trends", response_model=list[MoodTrendOut])
def mood_trends(
    range: int = Query(default=30, ge=7, le=90),
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> list[MoodTrendOut]:
    rows = features.mood_trends(session, current.user.id, range)
    return [MoodTrendOut.model_validate(row) for row in rows]


@mood_router.get("/insights", response_model=MoodInsightsOut)
def mood_insights(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MoodInsightsOut:
    return MoodInsightsOut.model_validate(features.mood_insights(session, current.user.id))


@journal_router.post("", response_model=JournalOut)
def create_journal(
    body: JournalIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> JournalOut:
    return JournalOut.model_validate(
        features.create_journal(session, crypto, current.user.id, body)
    )


@journal_router.get("", response_model=list[JournalOut])
def read_journals(
    q: str | None = Query(default=None, max_length=100),
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> list[JournalOut]:
    rows = features.list_journals(session, crypto, current.user.id, q)
    return [JournalOut.model_validate(row) for row in rows]


@journal_router.get("/{journal_id}", response_model=JournalOut)
def read_journal(
    journal_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> JournalOut:
    return JournalOut.model_validate(
        features.get_journal(session, crypto, current.user.id, journal_id)
    )


@journal_router.put("/{journal_id}", response_model=JournalOut)
def update_journal(
    journal_id: uuid.UUID,
    body: JournalIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> JournalOut:
    return JournalOut.model_validate(
        features.update_journal(session, crypto, current.user.id, journal_id, body)
    )


@journal_router.delete("/{journal_id}", response_model=MessageOut)
def delete_journal(
    journal_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    features.delete_journal(session, current.user.id, journal_id)
    return MessageOut(message="Entry deleted")


@exercise_router.get("", response_model=list[ExerciseOut])
def read_exercises(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> list[ExerciseOut]:
    return [ExerciseOut.model_validate(row) for row in features.list_exercises(session)]


@coping_router.post("/sessions", response_model=CopingSessionOut)
def create_coping_session(
    body: CopingSessionIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> CopingSessionOut:
    return CopingSessionOut.model_validate(
        features.create_coping_session(session, current.user.id, body)
    )


@sharing_router.post("/grants", response_model=SharingGrantOut)
def create_grant(
    body: SharingGrantIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> SharingGrantOut:
    return SharingGrantOut.model_validate(
        features.create_sharing_grant(session, current.user.id, body)
    )


@sharing_router.get("/grants", response_model=list[SharingGrantOut])
def read_grants(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> list[SharingGrantOut]:
    return [
        SharingGrantOut.model_validate(row)
        for row in features.list_sharing_grants(session, current.user.id)
    ]


@sharing_router.delete("/grants/{grant_id}", response_model=MessageOut)
def revoke_grant(
    grant_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    features.revoke_sharing_grant(session, current.user.id, grant_id)
    return MessageOut(message="Sharing grant revoked")
