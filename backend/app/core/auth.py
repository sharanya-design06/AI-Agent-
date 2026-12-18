"""Authentication and authorization (spec Sections 10.1, 10.2, SEC-03, SEC-08, SEC-09).

Every non-public route must declare its access with ``require_role(...)`` or ``require_login()``.
A test (TC-45) fails the build if a route is neither protected nor on the public allow-list.
"""

import hmac
import logging
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from fastapi import Depends, Request, Response
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.db import get_session
from app.core.errors import ApiError
from app.core.ratelimit import GENERAL_PER_MINUTE, get_limiter
from app.models.enums import AccountStatus, Role
from app.models.user import RefreshSession, User

ACCESS_COOKIE = "maxi_access"
REFRESH_COOKIE = "maxi_refresh"
CSRF_COOKIE = "maxi_csrf"
MFA_COOKIE = "maxi_mfa"

ACCESS_TTL = timedelta(minutes=15)
REFRESH_TTL = timedelta(days=7)
MFA_TTL = timedelta(minutes=10)
AUTH_PATH = "/api/v1/auth"
_ALGORITHM = "HS256"

# Marker read by the TC-45 route audit.
_PROTECTED_ATTR = "__maxi_protected__"
_auth_logger = logging.getLogger("maxi.auth")

_STATUS_ERRORS: dict[str, tuple[str, str]] = {
    AccountStatus.PENDING_VERIFICATION: ("EMAIL_NOT_VERIFIED", "Please verify your email first."),
    AccountStatus.SUSPENDED: ("ACCOUNT_SUSPENDED", "This account has been suspended."),
    AccountStatus.DEACTIVATED: ("ACCOUNT_DEACTIVATED", "This account is deactivated."),
}


def utcnow() -> datetime:
    return datetime.now(UTC)


def unauthenticated() -> ApiError:
    return ApiError(401, "UNAUTHENTICATED", "Please log in to continue.")


def _log_auth_rejection(reason: str, **fields: bool) -> None:
    _auth_logger.info(
        "authentication_rejected", extra={"fields": {"reason": reason, **fields}}
    )


def status_error(status: str) -> ApiError:
    code, message = _STATUS_ERRORS.get(status, ("FORBIDDEN", "You do not have access."))
    return ApiError(403, code, message)


# --- tokens ------------------------------------------------------------------------------------


def _encode(claims: dict[str, Any], ttl: timedelta, settings: Settings) -> str:
    now = utcnow()
    payload = {**claims, "iat": now, "exp": now + ttl}
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=_ALGORITHM)


def _decode(token: str, expected_type: str, settings: Settings) -> dict[str, Any]:
    try:
        claims: dict[str, Any] = jwt.decode(
            token, settings.JWT_SECRET, algorithms=[_ALGORITHM], options={"require": ["exp", "sub"]}
        )
    except jwt.PyJWTError as exc:
        if isinstance(exc, jwt.ExpiredSignatureError):
            reason = "token_expired"
        elif isinstance(exc, jwt.InvalidSignatureError):
            reason = "token_signature_invalid"
        else:
            reason = "token_decode_invalid"
        _log_auth_rejection(reason)
        raise unauthenticated() from None
    if claims.get("typ") != expected_type:
        _log_auth_rejection("token_type_mismatch")
        raise unauthenticated()
    return claims


def create_access_token(user: User, session_id: uuid.UUID, settings: Settings) -> str:
    claims = {"typ": "access", "sub": str(user.id), "sid": str(session_id), "role": user.role}
    return _encode(claims, ACCESS_TTL, settings)


def create_mfa_token(user: User, scope: str, settings: Settings) -> str:
    """Short-lived proof that the password step passed, scope ``verify`` or ``setup``."""
    return _encode({"typ": "mfa", "sub": str(user.id), "scope": scope}, MFA_TTL, settings)


def decode_mfa_token(token: str, settings: Settings) -> tuple[uuid.UUID, str]:
    claims = _decode(token, "mfa", settings)
    return uuid.UUID(claims["sub"]), str(claims["scope"])


# --- cookies -----------------------------------------------------------------------------------


def _secure(settings: Settings) -> bool:
    # Secure cookies need HTTPS; plain-http localhost is allowed in development only.
    return settings.ENV != "development"


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def set_csrf_cookie(response: Response, settings: Settings, token: str | None = None) -> None:
    response.set_cookie(
        CSRF_COOKIE,
        token or new_csrf_token(),
        max_age=int(REFRESH_TTL.total_seconds()),
        path="/",
        secure=_secure(settings),
        httponly=False,  # the SPA must read it to echo it in X-CSRF-Token
        samesite="lax",
    )


def set_session_cookies(
    response: Response, settings: Settings, access_token: str, refresh_token: str
) -> None:
    secure = _secure(settings)
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=int(ACCESS_TTL.total_seconds()),
        path="/",
        secure=secure,
        httponly=True,
        samesite="lax",
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        max_age=int(REFRESH_TTL.total_seconds()),
        path=AUTH_PATH,
        secure=secure,
        httponly=True,
        samesite="lax",
    )
    set_csrf_cookie(response, settings)  # rotate the CSRF token whenever a session starts
    response.delete_cookie(MFA_COOKIE, path=AUTH_PATH)


def set_mfa_cookie(response: Response, settings: Settings, token: str) -> None:
    response.set_cookie(
        MFA_COOKIE,
        token,
        max_age=int(MFA_TTL.total_seconds()),
        path=AUTH_PATH,
        secure=_secure(settings),
        httponly=True,
        samesite="lax",
    )


def clear_session_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path=AUTH_PATH)
    response.delete_cookie(MFA_COOKIE, path=AUTH_PATH)


def csrf_matches(request: Request) -> bool:
    cookie = request.cookies.get(CSRF_COOKIE, "")
    header = request.headers.get("x-csrf-token", "")
    return bool(cookie) and hmac.compare_digest(cookie, header)


# --- dependencies ------------------------------------------------------------------------------


@dataclass
class CurrentUser:
    user: User
    session_id: uuid.UUID


def get_current_user(
    request: Request,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> CurrentUser:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        cookie_header = request.headers.get("cookie", "")
        access_cookie_value_nonempty = any(
            name.strip() == ACCESS_COOKIE and bool(value.strip())
            for name, separator, value in (
                part.partition("=") for part in cookie_header.split(";")
            )
            if separator
        )
        _log_auth_rejection(
            "access_cookie_missing",
            cookie_header_present=bool(cookie_header),
            access_cookie_header_present=any(
                part.strip().partition("=")[0] == ACCESS_COOKIE
                for part in cookie_header.split(";")
            ),
            access_cookie_value_nonempty=access_cookie_value_nonempty,
        )
        raise unauthenticated()
    claims = _decode(token, "access", settings)
    try:
        user_id, session_id = uuid.UUID(claims["sub"]), uuid.UUID(claims["sid"])
    except (AttributeError, KeyError, TypeError, ValueError):
        _log_auth_rejection("access_claims_invalid")
        raise unauthenticated() from None

    # The session row is checked on every request so logout, password change and
    # suspension take effect at once instead of when the access token expires.
    row = session.get(RefreshSession, session_id)
    if row is None:
        _log_auth_rejection("session_not_found")
        raise unauthenticated()
    if row.revoked_at is not None:
        _log_auth_rejection("session_revoked")
        raise unauthenticated()
    if row.user_id != user_id:
        _log_auth_rejection("session_user_mismatch")
        raise unauthenticated()
    user = session.get(User, user_id)
    if user is None:
        _log_auth_rejection("user_not_found")
        raise unauthenticated()
    if user.status != AccountStatus.ACTIVE:
        raise status_error(user.status)

    get_limiter().hit("general", str(user.id), GENERAL_PER_MINUTE, 60)
    return CurrentUser(user=user, session_id=session_id)


setattr(get_current_user, _PROTECTED_ATTR, True)


def require_login() -> Any:
    """Any logged-in, active account."""
    return Depends(get_current_user)


def require_role(*roles: Role) -> Any:
    """Allow only the listed roles; everyone else gets 403 (spec 10.2)."""
    allowed = {r.value for r in roles}

    def check(current: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if current.user.role not in allowed:
            raise ApiError(403, "FORBIDDEN", "You do not have access.")
        return current

    setattr(check, _PROTECTED_ATTR, True)
    return Depends(check)


def is_protected(call: object) -> bool:
    return bool(getattr(call, _PROTECTED_ATTR, False))
