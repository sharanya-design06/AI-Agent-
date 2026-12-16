import uuid

from fastapi import BackgroundTasks, Depends, Request
from sqlalchemy.orm import Session

from app.core.auth import MFA_COOKIE, decode_mfa_token, unauthenticated
from app.core.config import Settings, get_settings
from app.core.crypto import FieldCrypto
from app.core.db import get_session
from app.services.accounts import ClientInfo
from app.services.email import EmailMessage, Mailer


def get_client(request: Request) -> ClientInfo:
    ip = request.client.host if request.client else "unknown"
    return ClientInfo(ip=ip, user_agent=request.headers.get("user-agent"))


def get_crypto(
    session: Session = Depends(get_session), settings: Settings = Depends(get_settings)
) -> FieldCrypto:
    """One per request, so decrypted data keys are never kept beyond it (spec 10.3)."""
    return FieldCrypto(session, settings.MASTER_KEK, settings.KEK_VERSION)


class MfaSubject:
    def __init__(self, user_id: uuid.UUID, scope: str) -> None:
        self.user_id = user_id
        self.scope = scope


def get_mfa_subject(request: Request, settings: Settings = Depends(get_settings)) -> MfaSubject:
    """Proof that the password step passed. Short-lived and limited to the 2FA endpoints."""
    token = request.cookies.get(MFA_COOKIE)
    if not token:
        raise unauthenticated()
    user_id, scope = decode_mfa_token(token, settings)
    return MfaSubject(user_id, scope)


def send_emails(background: BackgroundTasks, mailer: Mailer, messages: list[EmailMessage]) -> None:
    # Sent after the response so timing never reveals whether an email was actually sent.
    for message in messages:
        background.add_task(mailer.send, message)
