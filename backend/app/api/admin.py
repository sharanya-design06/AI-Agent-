import uuid

from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.orm import Session

from app.api.deps import send_emails
from app.core.auth import CurrentUser, require_role
from app.core.config import Settings, get_settings
from app.core.db import get_session
from app.models.enums import Role
from app.schemas.auth import AccountStatusIn, InviteCounsellorIn, InvitedOut, MessageOut
from app.services import accounts
from app.services.email import Mailer, get_mailer

router = APIRouter(prefix="/admin", tags=["admin"])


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
