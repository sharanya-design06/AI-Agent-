"""Permission and security tests: TC-17 to TC-22, TC-45, TC-56 (spec Section 16.2)."""

import logging
import re

import pytest
from fastapi.routing import APIRoute
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api import admin, assistant, auth, chat, counsellor, features, health, me, privacy, voice
from app.core.auth import is_protected
from app.core.crypto import CryptoError
from app.main import create_app
from app.models.enums import Role
from app.models.user import AuditLog
from app.services.email import EmailKind
from tests.conftest import (
    PASSWORD,
    ApiClient,
    InMemoryMailer,
    login,
    login_admin,
    make_staff,
    new_browser,
    register_and_verify,
)

R = "/api/v1/auth"
EMAIL = "student@example.com"

# Routes that are deliberately reachable without a role dependency, and why.
PUBLIC_ROUTES = {
    ("GET", "/api/v1/health"),  # liveness, no details
    ("POST", "/api/v1/auth/register"),  # guests register
    ("POST", "/api/v1/auth/verify-email"),  # token is the credential
    ("POST", "/api/v1/auth/resend-verification"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/login/2fa"),  # needs the short-lived password-step cookie
    ("POST", "/api/v1/auth/refresh"),  # authenticates with the refresh cookie itself
    ("POST", "/api/v1/auth/forgot-password"),
    ("POST", "/api/v1/auth/reset-password"),  # token is the credential
    ("POST", "/api/v1/auth/activate"),  # token is the credential
    ("POST", "/api/v1/auth/2fa/setup"),  # needs the password-step cookie
    ("POST", "/api/v1/auth/2fa/confirm"),  # needs the password-step cookie
    ("POST", "/api/v1/auth/reactivate"),  # credentials in the body
}


# --- TC-45: no endpoint without a role dependency -----------------------------------------------

# Add a new router module here when one is created. test_tc45_audit_sees_every_route fails if
# the app serves a route this list does not cover, so a forgotten router cannot slip through.
LEAF_ROUTERS = [
    health.router,
    auth.router,
    me.router,
    admin.router,
    chat.router,
    features.mood_router,
    features.journal_router,
    features.exercise_router,
    features.coping_router,
    features.sharing_router,
    counsellor.router,
    assistant.router,
    voice.router,
    privacy.consents_router,
    privacy.memory_router,
    privacy.trusted_router,
]
API_PREFIX = "/api/v1"


def _dependency_calls(dependant: object) -> list[object]:
    calls: list[object] = []
    for sub in getattr(dependant, "dependencies", []):
        calls.append(sub.call)
        calls.extend(_dependency_calls(sub))
    return calls


def _audited_routes() -> dict[tuple[str, str], APIRoute]:
    found: dict[tuple[str, str], APIRoute] = {}
    for router in LEAF_ROUTERS:
        for route in router.routes:
            if isinstance(route, APIRoute):
                for method in route.methods or ():
                    found[(method, API_PREFIX + route.path)] = route
    return found


def _served_routes() -> set[tuple[str, str]]:
    schema = create_app().openapi()
    return {(m.upper(), path) for path, item in schema["paths"].items() for m in item}


def test_tc45_audit_sees_every_route() -> None:
    audited = set(_audited_routes())
    assert len(audited) >= 20  # guards against an audit that silently walks nothing
    assert audited == _served_routes()


def test_tc45_every_route_has_a_role_dependency_or_is_explicitly_public() -> None:
    unprotected = [
        key
        for key, route in _audited_routes().items()
        if not any(is_protected(call) for call in _dependency_calls(route.dependant))
        and key not in PUBLIC_ROUTES
    ]
    assert unprotected == [], f"routes without a role dependency: {unprotected}"


def test_tc45_the_public_allow_list_has_no_stale_entries() -> None:
    assert set(_audited_routes()) >= PUBLIC_ROUTES


def test_tc45_the_audit_would_catch_an_unprotected_route() -> None:
    from fastapi import APIRouter

    rogue = APIRouter()

    @rogue.get("/leak")
    def leak() -> dict[str, str]:
        return {}

    route = next(r for r in rogue.routes if isinstance(r, APIRoute))
    assert not any(is_protected(c) for c in _dependency_calls(route.dependant))


# --- TC-17 / TC-18: guests and wrong roles -----------------------------------------------------


PROTECTED_CALLS = [
    ("GET", "/api/v1/me", None),
    ("PATCH", "/api/v1/me", {"display_name": "x"}),
    ("POST", "/api/v1/me/password", {}),
    ("POST", "/api/v1/me/deactivate", {"password": "x"}),
    ("DELETE", "/api/v1/me", {"password": "x", "confirmation": "DELETE"}),
    ("POST", "/api/v1/auth/logout", None),
    ("POST", "/api/v1/auth/logout-all", None),
    ("POST", "/api/v1/admin/counsellors", {"email": "a@b.co", "display_name": "A"}),
    ("PATCH", "/api/v1/admin/accounts/5b3ad9a5-2a10-4c8c-b4bd-2c7a2f9d4f30/status", {}),
]


@pytest.mark.parametrize(("method", "path", "body"), PROTECTED_CALLS)
def test_tc17_guest_calls_to_protected_endpoints_get_401(
    api: ApiClient, method: str, path: str, body: dict[str, object] | None
) -> None:
    response = api.request(method, path, json=body)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHENTICATED"


ADMIN_CALLS = [c for c in PROTECTED_CALLS if "/admin/" in c[1]]


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_CALLS)
def test_tc18_user_calling_admin_endpoints_gets_403(
    api: ApiClient,
    mailer: InMemoryMailer,
    method: str,
    path: str,
    body: dict[str, object] | None,
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    response = api.request(method, path, json=body)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_CALLS)
def test_tc18_counsellor_calling_admin_endpoints_gets_403(
    api: ApiClient, db: Session, method: str, path: str, body: dict[str, object] | None
) -> None:
    counsellor, secret = make_staff(db, Role.COUNSELLOR)
    assert login_admin(api, counsellor, secret).status_code == 200
    assert api.request(method, path, json=body).status_code == 403


def test_admin_and_counsellor_cannot_use_user_only_endpoints(api: ApiClient, db: Session) -> None:
    admin, secret = make_staff(db, Role.ADMIN)
    login_admin(api, admin, secret)
    assert api.post("/api/v1/me/deactivate", json={"password": "x"}).status_code == 403


def test_an_invited_account_without_a_password_cannot_log_in(api: ApiClient, db: Session) -> None:
    from app.models.enums import AccountStatus
    from app.models.user import User

    db.add(User(email="invitee@clinic.org", role="counsellor", status=AccountStatus.INVITED))
    db.commit()
    assert login(api, "invitee@clinic.org", PASSWORD).status_code == 401


# --- TC-22: CSRF -------------------------------------------------------------------------------


def test_tc22_post_without_the_csrf_header_is_refused(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    response = api.request("POST", "/api/v1/me/password", json={}, csrf=False)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_FAILED"


def test_tc22_a_wrong_csrf_token_is_refused_and_a_matching_one_passes(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    wrong = api.request(
        "POST", "/api/v1/auth/logout", headers={"X-CSRF-Token": "not-the-token"}, csrf=False
    )
    assert wrong.status_code == 403 and wrong.json()["error"]["code"] == "CSRF_FAILED"
    assert api.post("/api/v1/auth/logout").status_code == 200


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_tc22_every_unsafe_method_is_checked_even_for_guests(api: ApiClient, method: str) -> None:
    response = api.request(method, "/api/v1/auth/login", json={}, csrf=False)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_FAILED"


def test_get_requests_hand_out_a_csrf_cookie_but_do_not_need_one(api: ApiClient) -> None:
    response = api.get("/api/v1/health")
    assert response.status_code == 200
    assert "maxi_csrf" in api.cookies


# --- headers and cookies -------------------------------------------------------------------------


def test_security_headers_are_set_on_every_response(api: ApiClient) -> None:
    for response in (api.get("/api/v1/health"), api.get("/api/v1/nope"), api.get("/api/v1/me")):
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["Referrer-Policy"] == "no-referrer"
        assert response.headers["Permissions-Policy"] == (
            "camera=(), geolocation=(), microphone=(self)"
        )
        assert response.headers["Cache-Control"] == "no-store"
        assert "default-src 'self'" in response.headers["Content-Security-Policy"]
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["X-Request-ID"]
        assert "Strict-Transport-Security" not in response.headers  # development only


def test_production_cookies_are_secure_and_hsts_is_sent() -> None:
    from fastapi import FastAPI, Response
    from fastapi.testclient import TestClient

    from app.core.auth import set_session_cookies
    from app.core.config import Settings
    from app.core.middleware import install_middleware

    settings = Settings(
        _env_file=None,
        ENV="production",
        DATABASE_URL="postgresql+psycopg://u:p@db:5432/maxi?sslmode=require",
        JWT_SECRET="j" * 32,
        MASTER_KEK="k" * 32,
        HMAC_PSEUDONYM_KEY="h" * 32,
    )
    app = FastAPI()
    install_middleware(app, settings)

    @app.get("/session")
    def session(response: Response) -> dict[str, str]:
        set_session_cookies(response, settings, "access-token", "refresh-token")
        return {}

    response = TestClient(app, base_url="https://testserver").get("/session")
    issued = [
        c for c in response.headers.get_list("set-cookie") if "=" in c and "Max-Age=0" not in c
    ]
    assert {c.split("=")[0] for c in issued} == {"maxi_access", "maxi_refresh", "maxi_csrf"}
    assert all("Secure" in c and "SameSite=lax" in c for c in issued)
    assert "max-age=63072000" in response.headers["Strict-Transport-Security"]


def test_error_responses_never_leak_internals(api: ApiClient) -> None:
    for response in (
        api.get("/api/v1/me"),
        api.get("/api/v1/nope"),
        api.post("/api/v1/auth/login", json={}),
    ):
        body = response.text
        assert "Traceback" not in body and "sqlalchemy" not in body.lower()
        assert set(response.json()) == {"error"}


# --- rate limits ---------------------------------------------------------------------------------


def test_register_is_limited_to_five_per_hour_per_ip(api: ApiClient) -> None:
    codes = []
    for i in range(6):
        body = {
            "email": f"user{i}@example.com", "password": PASSWORD,
            "confirm_password": PASSWORD, "is_adult": True,
        }  # fmt: skip
        codes.append(api.post(f"{R}/register", json=body).status_code)
    assert codes == [202] * 5 + [429]


def test_authenticated_endpoints_are_limited_to_120_per_minute_per_user(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    codes = [api.get("/api/v1/me").status_code for _ in range(121)]
    assert codes[:120] == [200] * 120
    assert codes[120] == 429


def test_five_wrong_password_checks_on_a_sensitive_action_lock_it(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    attempts = [
        api.post("/api/v1/me/deactivate", json={"password": "wrong-password-1"}).status_code
        for _ in range(6)
    ]
    assert attempts == [400] * 5 + [429]
    assert api.post("/api/v1/me/deactivate", json={"password": PASSWORD}).status_code == 429


# --- TC-56: no content or secrets in logs or audit rows ----------------------------------------


def test_tc56_logs_never_contain_emails_passwords_or_tokens(
    api: ApiClient, mailer: InMemoryMailer, caplog: pytest.LogCaptureFixture
) -> None:
    logger = logging.getLogger("maxi")
    logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="maxi")
    try:
        register_and_verify(api, mailer, EMAIL)
        login(api, EMAIL, "wrong-password-xyz-1")
        login(api, EMAIL)
        api.post(f"{R}/forgot-password", json={"email": EMAIL})
        token = mailer.last_token(EmailKind.RESET_PASSWORD, EMAIL)
    finally:
        logger.removeHandler(caplog.handler)

    logged = "\n".join(r.getMessage() + str(getattr(r, "fields", "")) for r in caplog.records)
    assert "request" in logged  # requests were in fact logged
    for secret in (EMAIL, "student", PASSWORD, "wrong-password-xyz-1", token):
        assert secret not in logged


def test_tc56_audit_rows_hold_no_email_or_content(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL, "wrong-password-xyz-1")
    login(api, EMAIL)
    db.expire_all()
    rows = db.scalars(select(AuditLog)).all()
    assert {r.event for r in rows} >= {"register", "login_failed", "login_success"}
    for row in rows:
        dump = f"{row.event} {row.actor_role} {row.target_hash} {row.meta}"
        assert EMAIL not in dump and "student" not in dump
        assert row.target_hash is None or re.fullmatch(r"[0-9a-f]{64}", row.target_hash)


def test_a_second_browser_does_not_share_a_session(api: ApiClient, mailer: InMemoryMailer) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    assert new_browser(api).get("/api/v1/me").status_code == 401


# --- start-up key check ------------------------------------------------------------------------


def test_the_app_refuses_to_start_when_the_kek_self_test_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def broken(*_: object, **__: object) -> bytes:
        raise CryptoError("boom")

    monkeypatch.setattr("app.core.crypto.unwrap_dek", broken)
    with pytest.raises(CryptoError, match="refusing to start"):
        create_app()
