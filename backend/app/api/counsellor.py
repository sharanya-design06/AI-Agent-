import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, require_role
from app.core.db import get_session
from app.models.enums import Role
from app.schemas.features import CounsellorClientOut, MoodSummaryOut
from app.services import features

router = APIRouter(prefix="/counsellor", tags=["counsellor"])


@router.get("/profile", response_model=dict[str, str])
def read_profile(
    current: CurrentUser = require_role(Role.COUNSELLOR),
    session: Session = Depends(get_session),
) -> dict[str, str]:
    return features.counsellor_profile(session, current.user.id)


@router.get("/clients", response_model=list[CounsellorClientOut])
def read_clients(
    current: CurrentUser = require_role(Role.COUNSELLOR),
    session: Session = Depends(get_session),
) -> list[CounsellorClientOut]:
    rows = features.counsellor_clients(session, current.user.id)
    return [CounsellorClientOut.model_validate(row) for row in rows]


@router.get("/clients/{grant_id}/mood-summary", response_model=MoodSummaryOut)
def read_mood_summary(
    grant_id: uuid.UUID,
    current: CurrentUser = require_role(Role.COUNSELLOR),
    session: Session = Depends(get_session),
) -> MoodSummaryOut:
    row = features.counsellor_mood_summary(session, current.user.id, grant_id)
    return MoodSummaryOut.model_validate(row)


@router.post("/share-code/rotate", response_model=dict[str, str])
def rotate_share_code(
    current: CurrentUser = require_role(Role.COUNSELLOR),
    session: Session = Depends(get_session),
) -> dict[str, str]:
    from app.services import accounts

    code = accounts.rotate_counsellor_share_code(session, current.user.id)
    return {"share_code": code}
