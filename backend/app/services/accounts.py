"""Account lifecycle and authentication logic (spec Section 5, SEC-06, SEC-07, SEC-09, SEC-10).

Functions here never touch cookies or HTTP; they return what the API layer needs. Anything
that must survive a raised error (failure counters, reuse detection) is committed first.
"""

import math
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth import (
    REFRESH_TTL,
    CurrentUser,
    create_access_token,
    create_mfa_token,
    status_error,
)
from app.core.config import Settings
from app.core.crypto import CryptoError, FieldCrypto
from app.core.errors import ApiError
from app.core.ratelimit import (
    LOGIN_FAILURES,
    LOGIN_LOCKOUT,
    LOGIN_WINDOW,
    get_limiter,
    rate_limited,
)
from app.core.security import (
    burn_password_check,
    hash_password,
    hash_recovery_code,
    hash_token,
    ip_hash,
    needs_rehash,
    new_recovery_codes,
    new_token,
    new_totp_secret,
    rate_limit_key,
    tombstone_hash,
    totp_uri,
    validate_password,
    verify_password,
    verify_totp,
)
from app.models.core import ConsentRecord, CounsellorProfile
from app.models.enums import AccountStatus, AuditEvent, Role, TokenType
from app.models.user import (
    DeletionTombstone,
    OneTimeToken,
    Profile,
    RecoveryCode,
    RefreshSession,
    User,
)
from app.services.audit import log_event
from app.services.email import EmailKind, EmailMessage, action_link

VERIFY_TTL = timedelta(hours=24)
RESET_TTL = timedelta(minutes=30)
ACTIVATE_TTL = timedelta(hours=72)
STAFF_ROLES = {Role.COUNSELLOR.value, Role.ADMIN.value}
INVALID_LOGIN = "Email or password is incorrect"
BAD_CODE = "That code is not valid."


@dataclass(frozen=True)
class ClientInfo:
    ip: str
    user_agent: str | None


@dataclass
class LoginResult:
    user: User
    access_token: str | None = None
    refresh_token: str | None = None
    mfa_token: str | None = None


def _now() -> datetime:
    return datetime.now(UTC)


def _seconds_until(moment: datetime) -> int:
    return math.ceil((moment - _now()).total_seconds())


def find_user(session: Session, email: str) -> User | None:
    return session.scalar(select(User).where(User.email == email))


def _bad_link() -> ApiError:
    message = "This link has expired or was already used."
    return ApiError(400, "VALIDATION_ERROR", message, fields={"token": message})


def _password_error(message: str) -> ApiError:
    return ApiError(400, "VALIDATION_ERROR", message, fields={"password": message})


def onboarding_complete(session: Session, user: User) -> bool:
    if user.role != Role.USER:
        return True  # counsellors and admins have no onboarding
    profile = session.get(Profile, user.id)
    return bool(profile and profile.onboarding_complete)


# --- one-time tokens ---------------------------------------------------------------------------


def _issue_token(session: Session, user_id: uuid.UUID, kind: TokenType, ttl: timedelta) -> str:
    """Create a single-use token. Any earlier unused token of the same kind stops working."""
    session.execute(
        update(OneTimeToken)
        .where(
            OneTimeToken.user_id == user_id,
            OneTimeToken.type == kind.value,
            OneTimeToken.used_at.is_(None),
        )
        .values(used_at=_now())
    )
    raw, digest = new_token()
    session.add(
        OneTimeToken(user_id=user_id, type=kind.value, token_hash=digest, expires_at=_now() + ttl)
    )
    return raw


def _lock_valid_token(session: Session, raw: str, kind: TokenType) -> OneTimeToken:
    row = session.scalar(
        select(OneTimeToken)
        .where(OneTimeToken.token_hash == hash_token(raw), OneTimeToken.type == kind.value)
        .with_for_update()
    )
    if row is None or row.used_at is not None or row.expires_at <= _now():
        raise _bad_link()
    return row


# --- sessions ----------------------------------------------------------------------------------


def _start_session(
    session: Session, user: User, client: ClientInfo, settings: Settings
) -> tuple[str, str]:
    raw_refresh, digest = new_token()
    row = RefreshSession(
        user_id=user.id,
        token_hash=digest,
        user_agent=(client.user_agent or "")[:255] or None,
        ip_hash=ip_hash(client.ip),
        expires_at=_now() + REFRESH_TTL,
    )
    session.add(row)
    session.flush()
    return create_access_token(user, row.id, settings), raw_refresh


def revoke_sessions(
    session: Session, user_id: uuid.UUID, except_session: uuid.UUID | None = None
) -> None:
    statement = (
        update(RefreshSession)
        .where(RefreshSession.user_id == user_id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    if except_session is not None:
        statement = statement.where(RefreshSession.id != except_session)
    session.execute(statement)


def _finish_login(
    session: Session, user: User, client: ClientInfo, settings: Settings
) -> LoginResult:
    user.failed_logins, user.locked_until = 0, None
    access, refresh = _start_session(session, user, client, settings)
    log_event(
        session, AuditEvent.LOGIN_SUCCESS, actor_id=user.id, actor_role=user.role,
        target_user_id=user.id,
    )  # fmt: skip
    session.commit()
    return LoginResult(user, access_token=access, refresh_token=refresh)


# --- registration and verification -------------------------------------------------------------


def register(session: Session, settings: Settings, email: str, password: str) -> list[EmailMessage]:
    # Hash first, always: the "already registered" path then costs the same time as a new
    # account, so response timing does not reveal whether the email exists (SEC-07).
    password_hash = hash_password(password)
    if find_user(session, email) is not None:
        return [EmailMessage(email, EmailKind.ALREADY_REGISTERED)]

    user = User(
        email=email, password_hash=password_hash, role=Role.USER,
        status=AccountStatus.PENDING_VERIFICATION,
    )  # fmt: skip
    session.add(user)
    try:
        session.flush()
    except IntegrityError:  # lost a race with a concurrent registration of the same email
        session.rollback()
        return [EmailMessage(email, EmailKind.ALREADY_REGISTERED)]
    raw = _issue_token(session, user.id, TokenType.VERIFY_EMAIL, VERIFY_TTL)
    log_event(
        session, AuditEvent.REGISTER, actor_id=user.id, actor_role=Role.USER,
        target_user_id=user.id,
    )  # fmt: skip
    session.commit()
    link = action_link(settings, "/verify-email", raw)
    return [EmailMessage(email, EmailKind.VERIFY_EMAIL, link)]


def verify_email(session: Session, crypto: FieldCrypto, raw_token: str) -> None:
    token = _lock_valid_token(session, raw_token, TokenType.VERIFY_EMAIL)
    user = session.get(User, token.user_id)
    if user is None or user.status != AccountStatus.PENDING_VERIFICATION:
        raise _bad_link()
    token.used_at = _now()
    user.status = AccountStatus.ACTIVE
    crypto.create_user_key(user.id)  # 256-bit DEK wrapped by the KEK (spec 5.3)
    session.add(Profile(user_id=user.id))
    session.add(
        ConsentRecord(
            user_id=user.id,
            key="core_processing",
            version=1,
            granted=True,
        )
    )
    session.commit()


def resend_verification(session: Session, settings: Settings, email: str) -> list[EmailMessage]:
    user = find_user(session, email)
    if user is None or user.status != AccountStatus.PENDING_VERIFICATION:
        return []
    raw = _issue_token(session, user.id, TokenType.VERIFY_EMAIL, VERIFY_TTL)
    session.commit()
    return [
        EmailMessage(email, EmailKind.VERIFY_EMAIL, action_link(settings, "/verify-email", raw))
    ]


# --- login -------------------------------------------------------------------------------------


def _record_failed_attempt(
    session: Session, user: User | None, ip_key: str, account_key: str, stage: str
) -> None:
    limiter = get_limiter()
    limiter.record_failure("login_ip", ip_key, LOGIN_FAILURES, LOGIN_WINDOW, LOGIN_LOCKOUT)
    if user is None:
        limiter.record_failure(
            "login_acct", account_key, LOGIN_FAILURES, LOGIN_WINDOW, LOGIN_LOCKOUT
        )
    else:
        user.failed_logins += 1
        if user.failed_logins >= LOGIN_FAILURES:
            user.locked_until = _now() + timedelta(seconds=LOGIN_LOCKOUT)
            user.failed_logins = 0
    log_event(
        session, AuditEvent.LOGIN_FAILED, actor_id=user.id if user else None,
        actor_role=user.role if user else "guest", target_user_id=user.id if user else None,
        meta={"stage": stage},
    )  # fmt: skip


def _check_not_locked(user: User) -> None:
    if user.locked_until is None:
        return
    if user.locked_until > _now():
        raise rate_limited(_seconds_until(user.locked_until))
    user.failed_logins, user.locked_until = 0, None  # lockout has ended


def check_credentials(session: Session, email: str, password: str, client: ClientInfo) -> User:
    """Shared by login and reactivate: throttle, verify, and never reveal which part failed."""
    limiter = get_limiter()
    ip_key, account_key = rate_limit_key(client.ip), rate_limit_key(email)
    limiter.ensure_not_locked("login_ip", ip_key)
    user = find_user(session, email)
    if user is None:
        limiter.ensure_not_locked("login_acct", account_key)
    else:
        _check_not_locked(user)

    valid = False
    if user is not None and user.password_hash:
        valid = verify_password(user.password_hash, password)
    else:
        burn_password_check(password)  # same cost whether or not the email exists
    if not valid or user is None:
        _record_failed_attempt(session, user, ip_key, account_key, "password")
        session.commit()
        raise ApiError(401, "INVALID_CREDENTIALS", INVALID_LOGIN)

    if user.password_hash and needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)  # upgrade parameters on login (spec 10.1)
    return user


def login(
    session: Session, settings: Settings, email: str, password: str, client: ClientInfo
) -> LoginResult:
    user = check_credentials(session, email, password, client)
    blocked = {
        AccountStatus.PENDING_VERIFICATION, AccountStatus.SUSPENDED, AccountStatus.DEACTIVATED,
    }  # fmt: skip
    if user.status in blocked:
        session.commit()
        raise status_error(user.status)

    if user.role in STAFF_ROLES:
        # Counsellors and admins need TOTP before any session exists (SEC-10).
        scope = "setup" if user.status == AccountStatus.PENDING_2FA else "verify"
        session.commit()
        return LoginResult(user, mfa_token=create_mfa_token(user, scope, settings))
    if user.status != AccountStatus.ACTIVE:
        session.commit()
        raise status_error(user.status)
    return _finish_login(session, user, client, settings)


def login_2fa(
    session: Session, crypto: FieldCrypto, settings: Settings, user_id: uuid.UUID, code: str,
    client: ClientInfo,
) -> LoginResult:  # fmt: skip
    user = session.get(User, user_id)
    if user is None or user.role not in STAFF_ROLES or user.status != AccountStatus.ACTIVE:
        raise ApiError(401, "UNAUTHENTICATED", "Please log in to continue.")
    _check_not_locked(user)

    if not _code_is_valid(session, crypto, user, code):
        _record_failed_attempt(session, user, rate_limit_key(client.ip), "", "2fa")
        session.commit()
        raise ApiError(401, "INVALID_CREDENTIALS", BAD_CODE)
    return _finish_login(session, user, client, settings)


def _code_is_valid(session: Session, crypto: FieldCrypto, user: User, code: str) -> bool:
    code = code.strip()
    if user.totp_secret is not None:
        try:
            secret = crypto.decrypt_field(
                user.id, "users", "totp_secret", user.id, user.totp_secret
            )
        except CryptoError:
            return False
        if verify_totp(secret, code):
            return True
    # A recovery code works once.
    row = session.scalar(
        select(RecoveryCode)
        .where(
            RecoveryCode.user_id == user.id,
            RecoveryCode.code_hash == hash_recovery_code(code),
            RecoveryCode.used_at.is_(None),
        )
        .with_for_update()
    )
    if row is None:
        return False
    row.used_at = _now()
    return True


# --- two-factor enrolment ----------------------------------------------------------------------


def _pending_2fa_user(session: Session, user_id: uuid.UUID) -> User:
    user = session.get(User, user_id)
    if user is None or user.role not in STAFF_ROLES:
        raise ApiError(401, "UNAUTHENTICATED", "Please log in to continue.")
    if user.status != AccountStatus.PENDING_2FA:
        raise ApiError(409, "CONFLICT", "Two-factor setup is not needed for this account.")
    return user


def totp_setup(session: Session, crypto: FieldCrypto, user_id: uuid.UUID) -> tuple[str, str]:
    user = _pending_2fa_user(session, user_id)
    secret = new_totp_secret()
    user.totp_secret = crypto.encrypt_field(user.id, "users", "totp_secret", user.id, secret)
    session.commit()
    return secret, totp_uri(secret, user.email)


def totp_confirm(
    session: Session, crypto: FieldCrypto, settings: Settings, user_id: uuid.UUID, code: str,
    client: ClientInfo,
) -> tuple[LoginResult, list[str]]:  # fmt: skip
    user = _pending_2fa_user(session, user_id)
    if user.totp_secret is None:
        raise ApiError(409, "CONFLICT", "Start two-factor setup first.")
    _check_not_locked(user)
    secret = crypto.decrypt_field(user.id, "users", "totp_secret", user.id, user.totp_secret)
    if not verify_totp(secret, code.strip()):
        _record_failed_attempt(session, user, rate_limit_key(client.ip), "", "2fa_setup")
        session.commit()
        raise ApiError(401, "INVALID_CREDENTIALS", BAD_CODE)

    session.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    codes = new_recovery_codes()
    session.add_all(RecoveryCode(user_id=user.id, code_hash=hash_recovery_code(c)) for c in codes)
    user.status = AccountStatus.ACTIVE
    return _finish_login(session, user, client, settings), codes


# --- refresh and logout ------------------------------------------------------------------------


def refresh(
    session: Session, settings: Settings, raw_refresh: str, client: ClientInfo
) -> LoginResult:
    row = session.scalar(
        select(RefreshSession)
        .where(RefreshSession.token_hash == hash_token(raw_refresh))
        .with_for_update()
    )
    if row is None:
        raise ApiError(401, "UNAUTHENTICATED", "Please log in to continue.")
    if row.revoked_at is not None:
        # A rotated or revoked token was presented again: assume theft, end every session.
        revoke_sessions(session, row.user_id)
        log_event(
            session, AuditEvent.REFRESH_REUSE_DETECTED, actor_id=row.user_id, actor_role="user",
            target_user_id=row.user_id,
        )  # fmt: skip
        session.commit()
        raise ApiError(401, "UNAUTHENTICATED", "Please log in to continue.")
    user = session.get(User, row.user_id)
    if row.expires_at <= _now() or user is None:
        raise ApiError(401, "UNAUTHENTICATED", "Please log in to continue.")
    if user.status != AccountStatus.ACTIVE:
        raise status_error(user.status)

    row.revoked_at = _now()  # rotate: the old token is now dead
    access, new_refresh = _start_session(session, user, client, settings)
    session.commit()
    return LoginResult(user, access_token=access, refresh_token=new_refresh)


def logout(session: Session, session_id: uuid.UUID) -> None:
    session.execute(
        update(RefreshSession)
        .where(RefreshSession.id == session_id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    session.commit()


def logout_all(session: Session, user_id: uuid.UUID) -> None:
    revoke_sessions(session, user_id)
    session.commit()


# --- passwords ---------------------------------------------------------------------------------


def forgot_password(session: Session, settings: Settings, email: str) -> list[EmailMessage]:
    user = find_user(session, email)
    if user is None or user.status != AccountStatus.ACTIVE:
        return []
    raw = _issue_token(session, user.id, TokenType.RESET_PASSWORD, RESET_TTL)
    session.commit()
    link = action_link(settings, "/reset-password", raw)
    return [EmailMessage(email, EmailKind.RESET_PASSWORD, link)]


def reset_password(session: Session, raw_token: str, password: str) -> list[EmailMessage]:
    token = _lock_valid_token(session, raw_token, TokenType.RESET_PASSWORD)
    user = session.get(User, token.user_id)
    if user is None or user.status != AccountStatus.ACTIVE:
        raise _bad_link()
    error = validate_password(password, user.email, user.role)
    if error:
        raise _password_error(error)

    token.used_at = _now()
    user.password_hash = hash_password(password)
    user.failed_logins, user.locked_until = 0, None
    revoke_sessions(session, user.id)
    log_event(
        session, AuditEvent.PASSWORD_RESET, actor_id=user.id, actor_role=user.role,
        target_user_id=user.id,
    )  # fmt: skip
    session.commit()
    return [EmailMessage(user.email, EmailKind.PASSWORD_CHANGED)]


def _verify_own_password(user: User, password: str, field: str = "password") -> None:
    """Re-check the caller's password for sensitive actions, with its own failure lockout."""
    limiter = get_limiter()
    key = str(user.id)
    limiter.ensure_not_locked("pwcheck", key)
    if user.password_hash is None or not verify_password(user.password_hash, password):
        limiter.record_failure("pwcheck", key, LOGIN_FAILURES, LOGIN_WINDOW, LOGIN_LOCKOUT)
        message = "Password is incorrect."
        raise ApiError(400, "VALIDATION_ERROR", message, fields={field: message})
    limiter.clear_failures("pwcheck", key)


def change_password(
    session: Session, current: CurrentUser, current_password: str, new_password: str
) -> list[EmailMessage]:
    user = current.user
    _verify_own_password(user, current_password, field="current_password")
    error = validate_password(new_password, user.email, user.role)
    if error:
        raise ApiError(400, "VALIDATION_ERROR", error, fields={"new_password": error})

    user.password_hash = hash_password(new_password)
    revoke_sessions(session, user.id, except_session=current.session_id)  # SEC-09
    log_event(
        session, AuditEvent.PASSWORD_CHANGED, actor_id=user.id, actor_role=user.role,
        target_user_id=user.id,
    )  # fmt: skip
    session.commit()
    return [EmailMessage(user.email, EmailKind.PASSWORD_CHANGED)]


# --- invited accounts --------------------------------------------------------------------------


def activate_account(
    session: Session, crypto: FieldCrypto, settings: Settings, raw_token: str, password: str
) -> LoginResult:
    token = _lock_valid_token(session, raw_token, TokenType.ACTIVATE_ACCOUNT)
    user = session.get(User, token.user_id)
    if user is None or user.status != AccountStatus.INVITED:
        raise _bad_link()
    error = validate_password(password, user.email, user.role)  # 14+ characters for staff
    if error:
        raise _password_error(error)

    token.used_at = _now()
    user.password_hash = hash_password(password)
    user.status = AccountStatus.PENDING_2FA
    crypto.create_user_key(user.id)  # needed to encrypt the TOTP secret
    session.commit()
    return LoginResult(user, mfa_token=create_mfa_token(user, "setup", settings))


# --- deactivate, reactivate, delete ------------------------------------------------------------


def deactivate(session: Session, current: CurrentUser, password: str) -> None:
    user = current.user
    _verify_own_password(user, password)
    user.status = AccountStatus.DEACTIVATED
    revoke_sessions(session, user.id)
    log_event(
        session, AuditEvent.ACCOUNT_DEACTIVATED, actor_id=user.id, actor_role=user.role,
        target_user_id=user.id,
    )  # fmt: skip
    session.commit()


def reactivate(
    session: Session, settings: Settings, email: str, password: str, client: ClientInfo
) -> LoginResult:
    user = check_credentials(session, email, password, client)
    if user.status != AccountStatus.DEACTIVATED or user.role != Role.USER:
        session.commit()
        raise ApiError(401, "INVALID_CREDENTIALS", INVALID_LOGIN)
    user.status = AccountStatus.ACTIVE
    log_event(
        session, AuditEvent.ACCOUNT_REACTIVATED, actor_id=user.id, actor_role=user.role,
        target_user_id=user.id,
    )  # fmt: skip
    return _finish_login(session, user, client, settings)


def delete_account(session: Session, current: CurrentUser, password: str) -> list[EmailMessage]:
    """Irreversible erasure (spec 5.9, SEC-17): rows cascade away and the data key is destroyed."""
    user = current.user
    _verify_own_password(user, password)
    email, user_id, role = user.email, user.id, user.role
    log_event(
        session, AuditEvent.ACCOUNT_DELETED, actor_id=None, actor_role=role, target_user_id=user_id
    )
    session.add(DeletionTombstone(id_hash=tombstone_hash(user_id)))
    # Every user-owned table references users with ON DELETE CASCADE, including user_keys.
    session.delete(user)
    session.commit()
    return [EmailMessage(email, EmailKind.ACCOUNT_DELETED)]


# --- profile -----------------------------------------------------------------------------------


def get_profile(session: Session, user_id: uuid.UUID) -> Profile | None:
    return session.get(Profile, user_id)


def update_profile(session: Session, user_id: uuid.UUID, changes: dict[str, object]) -> Profile:
    profile = session.get(Profile, user_id)
    if profile is None:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    for name, value in changes.items():
        setattr(profile, name, value)
    session.commit()
    return profile


# --- admin -------------------------------------------------------------------------------------


def invite_counsellor(
    session: Session, settings: Settings, admin: User, email: str, display_name: str
) -> tuple[User, list[EmailMessage]]:
    if find_user(session, email) is not None:
        raise ApiError(
            409, "CONFLICT", "An account with this email already exists.",
            fields={"email": "An account with this email already exists."},
        )  # fmt: skip
    user = User(email=email, role=Role.COUNSELLOR, status=AccountStatus.INVITED)
    session.add(user)
    session.flush()
    session.add(Profile(user_id=user.id, display_name=display_name))
    session.add(
        CounsellorProfile(
            user_id=user.id,
            display_name=display_name,
            share_code=_new_share_code(session),
        )
    )
    raw = _issue_token(session, user.id, TokenType.ACTIVATE_ACCOUNT, ACTIVATE_TTL)
    log_event(
        session, AuditEvent.COUNSELLOR_INVITED, actor_id=admin.id, actor_role=admin.role,
        target_user_id=user.id,
    )  # fmt: skip
    session.commit()
    link = action_link(settings, "/activate", raw)
    return user, [EmailMessage(email, EmailKind.ACTIVATE_ACCOUNT, link)]


def _new_share_code(session: Session) -> str:
    alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(8))
        if (
            session.scalar(
                select(CounsellorProfile.user_id).where(CounsellorProfile.share_code == code)
            )
            is None
        ):
            return code


def rotate_counsellor_share_code(session: Session, user_id: uuid.UUID) -> str:
    profile = session.get(CounsellorProfile, user_id)
    if profile is None:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    profile.share_code = _new_share_code(session)
    session.commit()
    return profile.share_code


def resend_invitation(
    session: Session, settings: Settings, admin: User, counsellor_id: uuid.UUID
) -> list[EmailMessage]:
    user = session.get(User, counsellor_id)
    if user is None or user.role != Role.COUNSELLOR or user.status != AccountStatus.INVITED:
        raise ApiError(404, "NOT_FOUND", "Not found.")
    raw = _issue_token(session, user.id, TokenType.ACTIVATE_ACCOUNT, ACTIVATE_TTL)  # voids old link
    log_event(
        session, AuditEvent.COUNSELLOR_INVITED, actor_id=admin.id, actor_role=admin.role,
        target_user_id=user.id, meta={"resend": True},
    )  # fmt: skip
    session.commit()
    return [
        EmailMessage(
            user.email, EmailKind.ACTIVATE_ACCOUNT, action_link(settings, "/activate", raw)
        )
    ]


def set_account_status(
    session: Session, admin: User, target_id: uuid.UUID, status: str, reason_code: str | None
) -> list[EmailMessage]:
    target = session.get(User, target_id)
    if target is None:
        raise ApiError(404, "NOT_FOUND", "Not found.")

    if status == "suspended":
        if reason_code is None:
            raise ApiError(
                400, "VALIDATION_ERROR", "A reason code is required.",
                fields={"reason_code": "A reason code is required."},
            )  # fmt: skip
        if target.id == admin.id:
            raise ApiError(409, "CONFLICT", "You cannot suspend your own account.")
        if target.status != AccountStatus.ACTIVE:
            raise ApiError(409, "CONFLICT", "Only active accounts can be suspended.")
        if target.role == Role.ADMIN:
            others = session.scalar(
                select(User.id)
                .where(
                    User.role == Role.ADMIN, User.status == AccountStatus.ACTIVE,
                    User.id != target.id,
                )
                .limit(1)
            )  # fmt: skip
            if others is None:
                raise ApiError(409, "CONFLICT", "You cannot suspend the last active admin.")
        target.status = AccountStatus.SUSPENDED
        revoke_sessions(session, target.id)
        event, meta = AuditEvent.ACCOUNT_SUSPENDED, {"reason_code": reason_code}
    else:
        if target.status != AccountStatus.SUSPENDED:
            raise ApiError(409, "CONFLICT", "Only suspended accounts can be reactivated.")
        target.status = AccountStatus.ACTIVE
        event, meta = AuditEvent.ACCOUNT_REACTIVATED, {}

    log_event(
        session, event, actor_id=admin.id, actor_role=admin.role, target_user_id=target.id,
        meta=meta,
    )  # fmt: skip
    session.commit()
    return [EmailMessage(target.email, EmailKind.ACCOUNT_STATUS)]  # generic text, no reason


def create_admin(session: Session, crypto: FieldCrypto, email: str, password: str) -> User:
    """Used only by the CLI (spec 4.2). The API can never create an admin (TC-13)."""
    email = email.strip().lower()
    if find_user(session, email) is not None:
        raise ValueError("An account with this email already exists.")
    error = validate_password(password, email, Role.ADMIN)
    if error:
        raise ValueError(error)
    user = User(
        email=email, password_hash=hash_password(password), role=Role.ADMIN,
        status=AccountStatus.PENDING_2FA,
    )  # fmt: skip
    session.add(user)
    session.flush()
    crypto.create_user_key(user.id)
    session.add(Profile(user_id=user.id))
    log_event(session, AuditEvent.ADMIN_CREATED, actor_id=None, actor_role="system",
              target_user_id=user.id)  # fmt: skip
    session.commit()
    return user
