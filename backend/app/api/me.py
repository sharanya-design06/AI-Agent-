from fastapi import APIRouter, BackgroundTasks, Depends, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_crypto, send_emails
from app.core.auth import CurrentUser, clear_session_cookies, require_login, require_role
from app.core.crypto import FieldCrypto
from app.core.db import get_session
from app.models.enums import Role
from app.schemas.auth import (
    ChangePasswordIn,
    DeleteAccountIn,
    MeOut,
    MessageOut,
    PasswordIn,
    ProfileOut,
    ProfilePatch,
)
from app.services import accounts, privacy
from app.services.email import Mailer, get_mailer

router = APIRouter(prefix="/me", tags=["me"])


def _me(session: Session, current: CurrentUser) -> MeOut:
    profile = accounts.get_profile(session, current.user.id)
    return MeOut(
        email=current.user.email,
        role=current.user.role,
        status=current.user.status,
        profile=ProfileOut.model_validate(profile, from_attributes=True) if profile else None,
    )


@router.get("", response_model=MeOut)
def read_me(
    current: CurrentUser = require_login(), session: Session = Depends(get_session)
) -> MeOut:
    return _me(session, current)


@router.patch("", response_model=MeOut)
def update_me(
    body: ProfilePatch,
    current: CurrentUser = require_login(),
    session: Session = Depends(get_session),
) -> MeOut:
    changes = body.model_dump(exclude_unset=True)
    if changes:
        accounts.update_profile(session, current.user.id, changes)
    return _me(session, current)


@router.post("/password", response_model=MessageOut)
def change_password(
    body: ChangePasswordIn,
    background: BackgroundTasks,
    current: CurrentUser = require_login(),
    session: Session = Depends(get_session),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    messages = accounts.change_password(session, current, body.current_password, body.new_password)
    send_emails(background, mailer, messages)
    return MessageOut(message="Password changed")


@router.post("/deactivate", response_model=MessageOut)
def deactivate(
    body: PasswordIn,
    response: Response,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    accounts.deactivate(session, current, body.password)
    clear_session_cookies(response)
    return MessageOut(message="Account deactivated")


@router.get("/export")
def export_me(
    current: CurrentUser = require_role(Role.USER, Role.COUNSELLOR),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> JSONResponse:
    data = privacy.export_user(session, crypto, current.user.id, actor_role=current.user.role)
    return JSONResponse(
        content=jsonable_encoder(data),
        headers={"Content-Disposition": 'attachment; filename="maxi-export.json"'},
    )


@router.delete("", response_model=MessageOut)
def delete_me(
    body: DeleteAccountIn,
    response: Response,
    background: BackgroundTasks,
    current: CurrentUser = require_role(Role.USER, Role.COUNSELLOR),
    session: Session = Depends(get_session),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    messages = accounts.delete_account(session, current, body.password)
    clear_session_cookies(response)
    send_emails(background, mailer, messages)
    return MessageOut(message="Your account and data were deleted")
