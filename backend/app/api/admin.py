import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import send_emails
from app.core.auth import CurrentUser, require_role
from app.core.config import Settings, get_settings
from app.core.db import get_session
from app.models.enums import Role
from app.schemas.auth import AccountStatusIn, InviteCounsellorIn, InvitedOut, MessageOut
from app.schemas.features import (
    AccountOut,
    AdminMetricOut,
    AuditLogOut,
    CounsellorOut,
    ExerciseAdminIn,
    ExerciseOut,
    HealthOut,
)
from app.services import accounts, features
from app.services.email import Mailer, get_mailer

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/accounts", response_model=list[AccountOut])
def read_accounts(
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> list[AccountOut]:
    return [AccountOut.model_validate(row) for row in features.admin_accounts(session)]


@router.post("/counsellors", status_code=201, response_model=InvitedOut)
def invite_counsellor(
    body: InviteCounsellorIn,
    background: BackgroundTasks,
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    mailer: Mailer = Depends(get_mailer),
) -> InvitedOut:
    user, messages = accounts.invite_counsellor(
        session, settings, current.user, body.email, body.display_name
    )
    send_emails(background, mailer, messages)
    return InvitedOut(id=str(user.id), status=user.status)


@router.post("/counsellors/{counsellor_id}/resend", response_model=MessageOut)
def resend_invitation(
    counsellor_id: uuid.UUID,
    background: BackgroundTasks,
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    messages = accounts.resend_invitation(session, settings, current.user, counsellor_id)
    send_emails(background, mailer, messages)
    return MessageOut(message="Invitation re-sent")


@router.patch("/accounts/{account_id}/status", response_model=MessageOut)
def set_status(
    account_id: uuid.UUID,
    body: AccountStatusIn,
    background: BackgroundTasks,
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    messages = accounts.set_account_status(
        session, current.user, account_id, body.status, body.reason_code
    )
    send_emails(background, mailer, messages)
    return MessageOut(message="Status updated")


@router.get("/counsellors", response_model=list[CounsellorOut])
def read_counsellors(
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> list[CounsellorOut]:
    return [CounsellorOut.model_validate(row) for row in features.admin_counsellors(session)]


@router.get("/content/exercises", response_model=list[ExerciseOut])
def read_exercises(
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> list[ExerciseOut]:
    return [ExerciseOut.model_validate(row) for row in features.admin_exercises(session)]


@router.post("/content/exercises", response_model=ExerciseOut)
def create_exercise(
    body: ExerciseAdminIn,
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> ExerciseOut:
    return ExerciseOut.model_validate(features.create_exercise(session, body))


@router.patch("/content/exercises/{exercise_id}", response_model=ExerciseOut)
def update_exercise(
    exercise_id: uuid.UUID,
    body: ExerciseAdminIn,
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> ExerciseOut:
    return ExerciseOut.model_validate(features.update_exercise(session, exercise_id, body))


@router.get("/metrics", response_model=AdminMetricOut)
def read_metrics(
    days: int = Query(default=30, ge=7, le=90),
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> AdminMetricOut:
    return AdminMetricOut.model_validate(features.admin_metrics(session, days))


@router.get("/audit-logs", response_model=list[AuditLogOut])
def read_audit_logs(
    event: str | None = None,
    actor_role: str | None = None,
    days: int = Query(default=30, ge=1, le=90),
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> list[AuditLogOut]:
    rows = features.admin_audit_logs(session, event, actor_role, days)
    return [AuditLogOut.model_validate(row) for row in rows]


@router.get("/health", response_model=HealthOut)
def read_health(
    current: CurrentUser = require_role(Role.ADMIN),
    session: Session = Depends(get_session),
) -> HealthOut:
    return HealthOut.model_validate(features.admin_health(session))
