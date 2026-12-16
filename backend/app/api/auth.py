from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from sqlalchemy.orm import Session

from app.api.deps import (
    MfaSubject,
    get_client,
    get_crypto,
    get_mfa_subject,
    send_emails,
)
from app.core.auth import (
    REFRESH_COOKIE,
    CurrentUser,
    clear_session_cookies,
    require_login,
    set_mfa_cookie,
    set_session_cookies,
    unauthenticated,
)
from app.core.config import Settings, get_settings
from app.core.crypto import FieldCrypto
from app.core.db import get_session
from app.core.ratelimit import FORGOT_PER_HOUR, REGISTER_PER_HOUR, RESEND_PER_MINUTE, get_limiter
from app.core.security import rate_limit_key
from app.schemas.auth import (
    CodeIn,
    EmailIn,
    LoginIn,
    MessageOut,
    RegisterIn,
    SessionOut,
    SetPasswordIn,
    TokenIn,
    TwoFactorConfirmOut,
    TwoFactorSetupOut,
)
from app.services import accounts
from app.services.accounts import ClientInfo, LoginResult
from app.services.email import Mailer, get_mailer

router = APIRouter(prefix="/auth", tags=["auth"])

GENERIC_ACCEPTED = "If that email can be used, we sent you a message."


def _limit_register(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    get_limiter().hit("register", rate_limit_key(ip), REGISTER_PER_HOUR, 3600)


def _session_out(session: Session, result: LoginResult) -> SessionOut:
    user = result.user
    return SessionOut(
        role=user.role,
        status=user.status,
        onboarding_complete=accounts.onboarding_complete(session, user),
    )


def _apply_cookies(response: Response, settings: Settings, result: LoginResult) -> None:
    if result.access_token and result.refresh_token:
        set_session_cookies(response, settings, result.access_token, result.refresh_token)
    elif result.mfa_token:
        set_mfa_cookie(response, settings, result.mfa_token)


@router.post("/register", status_code=202, response_model=MessageOut)
def register(
    body: RegisterIn,
    background: BackgroundTasks,
    _: None = Depends(_limit_register),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    # Same response whether or not the email already exists (SEC-07).
    send_emails(background, mailer, accounts.register(session, settings, body.email, body.password))
    return MessageOut(message="Check your email")


@router.post("/verify-email", response_model=MessageOut)
def verify_email(
    body: TokenIn,
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> MessageOut:
    accounts.verify_email(session, crypto, body.token)
    return MessageOut(message="Email verified")


@router.post("/resend-verification", status_code=202, response_model=MessageOut)
def resend_verification(
    body: EmailIn,
    request: Request,
    background: BackgroundTasks,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    ip = request.client.host if request.client else "unknown"
    limiter = get_limiter()
    limiter.hit("resend_email", rate_limit_key(body.email), RESEND_PER_MINUTE, 60)
    limiter.hit("resend_ip", rate_limit_key(ip), RESEND_PER_MINUTE, 60)
    send_emails(background, mailer, accounts.resend_verification(session, settings, body.email))
    return MessageOut(message=GENERIC_ACCEPTED)


@router.post("/login", response_model=SessionOut)
def login(
    body: LoginIn,
    response: Response,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    client: ClientInfo = Depends(get_client),
) -> SessionOut:
    result = accounts.login(session, settings, body.email, body.password, client)
    _apply_cookies(response, settings, result)
    return _session_out(session, result)


@router.post("/login/2fa", response_model=SessionOut)
def login_2fa(
    body: CodeIn,
    response: Response,
    subject: MfaSubject = Depends(get_mfa_subject),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
    settings: Settings = Depends(get_settings),
    client: ClientInfo = Depends(get_client),
) -> SessionOut:
    if subject.scope != "verify":
        raise unauthenticated()
    result = accounts.login_2fa(session, crypto, settings, subject.user_id, body.code, client)
    _apply_cookies(response, settings, result)
    return _session_out(session, result)


@router.post("/refresh", response_model=SessionOut)
def refresh(
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    client: ClientInfo = Depends(get_client),
) -> SessionOut:
    # Authenticates with the refresh cookie itself, so it has no role dependency (TC-45 allow-list).
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise unauthenticated()
    result = accounts.refresh(session, settings, token, client)
    _apply_cookies(response, settings, result)
    return _session_out(session, result)


@router.post("/logout", response_model=MessageOut)
def logout(
    response: Response,
    current: CurrentUser = require_login(),
    session: Session = Depends(get_session),
) -> MessageOut:
    accounts.logout(session, current.session_id)
    clear_session_cookies(response)
    return MessageOut(message="Logged out")


@router.post("/logout-all", response_model=MessageOut)
def logout_all(
    response: Response,
    current: CurrentUser = require_login(),
    session: Session = Depends(get_session),
) -> MessageOut:
    accounts.logout_all(session, current.user.id)
    clear_session_cookies(response)
    return MessageOut(message="Logged out everywhere")


@router.post("/forgot-password", status_code=202, response_model=MessageOut)
def forgot_password(
    body: EmailIn,
    request: Request,
    background: BackgroundTasks,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    ip = request.client.host if request.client else "unknown"
    limiter = get_limiter()
    limiter.hit("forgot_email", rate_limit_key(body.email), FORGOT_PER_HOUR, 3600)
    limiter.hit("forgot_ip", rate_limit_key(ip), FORGOT_PER_HOUR, 3600)
    send_emails(background, mailer, accounts.forgot_password(session, settings, body.email))
    return MessageOut(message="If an account exists, we sent a link.")


@router.post("/reset-password", response_model=MessageOut)
def reset_password(
    body: SetPasswordIn,
    background: BackgroundTasks,
    session: Session = Depends(get_session),
    mailer: Mailer = Depends(get_mailer),
) -> MessageOut:
    send_emails(background, mailer, accounts.reset_password(session, body.token, body.password))
    return MessageOut(message="Password changed")


@router.post("/activate", response_model=SessionOut)
def activate(
    body: SetPasswordIn,
    response: Response,
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
    settings: Settings = Depends(get_settings),
) -> SessionOut:
    result = accounts.activate_account(session, crypto, settings, body.token, body.password)
    _apply_cookies(response, settings, result)
    return _session_out(session, result)


@router.post("/2fa/setup", response_model=TwoFactorSetupOut)
def two_factor_setup(
    subject: MfaSubject = Depends(get_mfa_subject),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> TwoFactorSetupOut:
    if subject.scope != "setup":
        raise unauthenticated()
    secret, uri = accounts.totp_setup(session, crypto, subject.user_id)
    return TwoFactorSetupOut(secret=secret, otpauth_uri=uri)


@router.post("/2fa/confirm", response_model=TwoFactorConfirmOut)
def two_factor_confirm(
    body: CodeIn,
    response: Response,
    subject: MfaSubject = Depends(get_mfa_subject),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
    settings: Settings = Depends(get_settings),
    client: ClientInfo = Depends(get_client),
) -> TwoFactorConfirmOut:
    if subject.scope != "setup":
        raise unauthenticated()
    result, codes = accounts.totp_confirm(
        session, crypto, settings, subject.user_id, body.code, client
    )
    _apply_cookies(response, settings, result)
    out = _session_out(session, result)
    return TwoFactorConfirmOut(**out.model_dump(), recovery_codes=codes)


@router.post("/reactivate", response_model=SessionOut)
def reactivate(
    body: LoginIn,
    response: Response,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    client: ClientInfo = Depends(get_client),
) -> SessionOut:
    result = accounts.reactivate(session, settings, body.email, body.password, client)
    _apply_cookies(response, settings, result)
    return _session_out(session, result)
