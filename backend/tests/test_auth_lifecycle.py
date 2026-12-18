"""Authentication and account lifecycle tests: TC-01 to TC-16 (spec Section 16.1)."""

import logging
from datetime import UTC, datetime, timedelta

import pyotp
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.crypto import CryptoError
from app.core.security import tombstone_hash
from app.models.enums import AccountStatus, Role
from app.models.user import (
    AuditLog,
    DeletionTombstone,
    OneTimeToken,
    Profile,
    RecoveryCode,
    UserKey,
)
from app.services.email import EmailKind
from tests.conftest import (
    PASSWORD,
    STAFF_PASSWORD,
    ApiClient,
    InMemoryMailer,
    crypto_for,
    login,
    login_admin,
    make_staff,
    make_user,
    new_browser,
    register_and_verify,
    reload_user,
)

R = "/api/v1/auth"
EMAIL = "student@example.com"


def register_body(**overrides: object) -> dict[str, object]:
    body: dict[str, object] = {
        "email": EMAIL,
        "password": PASSWORD,
        "confirm_password": PASSWORD,
        "is_adult": True,
    }
    return {**body, **overrides}


def audit_events(db: Session, event: str) -> list[AuditLog]:
    db.expire_all()
    return list(db.scalars(select(AuditLog).where(AuditLog.event == event)))


# --- TC-01 / TC-02 / TC-03: registration -------------------------------------------------------


def test_tc01_register_creates_pending_user_and_sends_one_email(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    response = api.post(f"{R}/register", json=register_body())
    assert response.status_code == 202
    user = reload_user(db, EMAIL)
    assert user is not None
    assert (user.role, user.status) == ("user", "pending_verification")
    assert user.password_hash is not None and user.password_hash.startswith("$argon2id$")
    assert len(mailer.of_kind(EmailKind.VERIFY_EMAIL, EMAIL)) == 1
    assert len(audit_events(db, "register")) == 1


def test_tc02_existing_email_gets_identical_response_and_an_already_registered_email(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    first = api.post(f"{R}/register", json=register_body())
    second = api.post(f"{R}/register", json=register_body())
    assert (second.status_code, second.json()) == (first.status_code, first.json())
    assert len(mailer.of_kind(EmailKind.VERIFY_EMAIL)) == 1
    assert len(mailer.of_kind(EmailKind.ALREADY_REGISTERED, EMAIL)) == 1
    assert db.scalar(select(func.count()).select_from(Profile.__table__)) == 0
    assert reload_user(db, EMAIL) is not None


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"password": "short", "confirm_password": "short"}, "password"),
        ({"password": "1234567890", "confirm_password": "1234567890"}, "password"),
        ({"email": "student@example.com", "password": "my-student-pass-1"}, "password"),
        ({"confirm_password": "different-password-1"}, "confirm_password"),
        ({"is_adult": False}, "is_adult"),
        ({"email": "not-an-email"}, "email"),
    ],
)
def test_tc03_invalid_registration_is_rejected_with_field_errors(
    api: ApiClient, db: Session, overrides: dict[str, object], field: str
) -> None:
    if field == "password" and "my-student-pass-1" in str(overrides):
        overrides = {**overrides, "confirm_password": "my-student-pass-1"}
    response = api.post(f"{R}/register", json=register_body(**overrides))
    assert response.status_code == 400
    assert field in response.json()["error"]["fields"]
    assert reload_user(db, EMAIL) is None


def test_email_is_trimmed_and_lowercased(api: ApiClient, db: Session) -> None:
    api.post(f"{R}/register", json=register_body(email="  Student@Example.COM "))
    assert reload_user(db, EMAIL) is not None


# --- TC-04 / TC-05: email verification ---------------------------------------------------------


def test_tc04_verification_activates_creates_key_and_profile_and_is_single_use(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    api.post(f"{R}/register", json=register_body())
    token = mailer.last_token(EmailKind.VERIFY_EMAIL, EMAIL)

    assert api.post(f"{R}/verify-email", json={"token": token}).status_code == 200
    user = reload_user(db, EMAIL)
    assert user is not None and user.status == "active"
    assert db.get(UserKey, user.id) is not None
    profile = db.get(Profile, user.id)
    assert profile is not None
    assert (profile.timezone, profile.language, profile.onboarding_complete) == (
        "Asia/Kolkata",
        "en",
        False,
    )

    again = api.post(f"{R}/verify-email", json={"token": token})
    assert again.status_code == 400
    assert "token" in again.json()["error"]["fields"]


def test_tc05_expired_verification_token_is_rejected(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    api.post(f"{R}/register", json=register_body())
    token = mailer.last_token(EmailKind.VERIFY_EMAIL, EMAIL)
    db.execute(update(OneTimeToken).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
    db.commit()
    response = api.post(f"{R}/verify-email", json={"token": token})
    assert response.status_code == 400
    assert "expired" in response.json()["error"]["message"]
    assert reload_user(db, EMAIL).status == "pending_verification"  # type: ignore[union-attr]


def test_resend_verification_replaces_the_old_link(api: ApiClient, mailer: InMemoryMailer) -> None:
    api.post(f"{R}/register", json=register_body())
    old = mailer.last_token(EmailKind.VERIFY_EMAIL, EMAIL)
    assert api.post(f"{R}/resend-verification", json={"email": EMAIL}).status_code == 202
    new = mailer.last_token(EmailKind.VERIFY_EMAIL, EMAIL)
    assert new != old
    assert api.post(f"{R}/verify-email", json={"token": old}).status_code == 400
    assert api.post(f"{R}/verify-email", json={"token": new}).status_code == 200


def test_resend_is_limited_to_one_per_minute_and_reveals_nothing(api: ApiClient) -> None:
    unknown = api.post(f"{R}/resend-verification", json={"email": "nobody@example.com"})
    again = api.post(f"{R}/resend-verification", json={"email": "nobody@example.com"})
    assert unknown.status_code == 202
    assert again.status_code == 429
    assert again.json()["error"]["retry_after_seconds"] > 0


# --- TC-06 / TC-07 / TC-08: login --------------------------------------------------------------


def test_tc06_five_failures_then_lockout_for_fifteen_minutes(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    register_and_verify(api, mailer, EMAIL)
    statuses = [login(api, EMAIL, "wrong-password-1").status_code for _ in range(5)]
    assert statuses == [401] * 5

    locked = login(api, EMAIL, "wrong-password-1")
    assert locked.status_code == 429
    assert 14 * 60 <= locked.json()["error"]["retry_after_seconds"] <= 15 * 60
    # Even the correct password is refused while locked.
    assert login(api, EMAIL).status_code == 429
    user = reload_user(db, EMAIL)
    assert user is not None and user.locked_until is not None
    assert len(audit_events(db, "login_failed")) == 5


def test_lockout_ends_and_a_correct_login_resets_the_counter(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    from app.core.ratelimit import get_limiter

    register_and_verify(api, mailer, EMAIL)
    for _ in range(5):
        login(api, EMAIL, "wrong-password-1")
    user = reload_user(db, EMAIL)
    assert user is not None
    user.locked_until = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    get_limiter().reset()  # the per-IP lock is in memory; simulate its 15 minutes passing too

    assert login(api, EMAIL).status_code == 200
    user = reload_user(db, EMAIL)
    assert user is not None
    assert (user.failed_logins, user.locked_until) == (0, None)


def test_unknown_email_is_throttled_and_answered_like_a_wrong_password(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    known = login(api, EMAIL, "wrong-password-1")
    unknown = login(api, "ghost@example.com", "wrong-password-1")
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    assert known.json()["error"]["message"] == "Email or password is incorrect"


def test_tc07_login_before_verification_is_refused_only_after_a_correct_password(
    api: ApiClient,
) -> None:
    api.post(f"{R}/register", json=register_body())
    assert login(api, EMAIL, "wrong-password-1").status_code == 401  # no status leak
    response = login(api, EMAIL)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"


def test_tc08_login_reports_onboarding_state(api: ApiClient, mailer: InMemoryMailer) -> None:
    register_and_verify(api, mailer, EMAIL)
    first = login(api, EMAIL)
    assert first.status_code == 200
    assert first.json() == {"role": "user", "status": "active", "onboarding_complete": False}

    assert api.patch("/api/v1/me", json={"onboarding_complete": True}).status_code == 200
    api.post(f"{R}/logout")
    assert login(api, EMAIL).json()["onboarding_complete"] is True


def test_login_sets_httponly_cookies_and_rotates_csrf(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    before = api.cookies.get("maxi_csrf")
    response = login(api, EMAIL)
    cookies = response.headers.get_list("set-cookie")
    access = next(c for c in cookies if c.startswith("maxi_access="))
    refresh = next(c for c in cookies if c.startswith("maxi_refresh="))
    csrf = next(c for c in cookies if c.startswith("maxi_csrf="))
    for cookie in (access, refresh):
        assert "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert "HttpOnly" not in csrf
    assert api.cookies.get("maxi_csrf") != before


def test_invalid_access_cookie_logs_only_a_safe_rejection_reason(
    api: ApiClient, caplog: pytest.LogCaptureFixture
) -> None:
    access_cookie = "invalid-access-cookie-marker"
    root_logger = logging.getLogger("maxi")
    root_logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="maxi.auth")
    try:
        api.cookies.set("maxi_access", access_cookie, domain="testserver.local", path="/")
        response = api.get("/api/v1/me")
    finally:
        root_logger.removeHandler(caplog.handler)

    assert response.status_code == 401
    log_text = " ".join(
        record.getMessage() + str(getattr(record, "fields", "")) for record in caplog.records
    )
    assert "authentication_rejected" in log_text
    assert "token_decode_invalid" in log_text
    assert access_cookie not in log_text


def test_missing_access_cookie_logs_a_safe_rejection_reason(
    api: ApiClient, caplog: pytest.LogCaptureFixture
) -> None:
    root_logger = logging.getLogger("maxi")
    root_logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="maxi.auth")
    try:
        response = api.get("/api/v1/me")
    finally:
        root_logger.removeHandler(caplog.handler)

    assert response.status_code == 401
    log_text = " ".join(
        record.getMessage() + str(getattr(record, "fields", "")) for record in caplog.records
    )
    assert "authentication_rejected" in log_text
    assert "access_cookie_missing" in log_text
    assert "cookie_header_present': False" in log_text
    assert "access_cookie_header_present': False" in log_text
    assert "access_cookie_value_nonempty': False" in log_text


def test_empty_access_cookie_logs_only_safe_header_presence(
    api: ApiClient, caplog: pytest.LogCaptureFixture
) -> None:
    root_logger = logging.getLogger("maxi")
    root_logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="maxi.auth")
    try:
        response = api.get("/api/v1/me", headers={"Cookie": "maxi_access="})
    finally:
        root_logger.removeHandler(caplog.handler)

    assert response.status_code == 401
    log_text = " ".join(
        record.getMessage() + str(getattr(record, "fields", "")) for record in caplog.records
    )
    assert "access_cookie_missing" in log_text
    assert "cookie_header_present': True" in log_text
    assert "access_cookie_header_present': True" in log_text
    assert "access_cookie_value_nonempty': False" in log_text
    assert "maxi_access=" not in log_text


# --- TC-09: two-factor for staff ---------------------------------------------------------------


def test_tc09_admin_gets_no_session_until_totp_is_verified(api: ApiClient, db: Session) -> None:
    admin, secret = make_staff(db, Role.ADMIN)
    response = login(api, admin.email, STAFF_PASSWORD)
    assert response.status_code == 200
    assert response.json()["role"] == "admin"
    assert "maxi_access" not in api.cookies  # password alone grants nothing
    assert api.get("/api/v1/me").status_code == 401

    wrong = api.post(f"{R}/login/2fa", json={"code": "000000"})
    assert wrong.status_code == 401
    assert api.get("/api/v1/me").status_code == 401

    ok = api.post(f"{R}/login/2fa", json={"code": pyotp.TOTP(secret).now()})
    assert ok.status_code == 200
    assert api.get("/api/v1/me").json()["role"] == "admin"


def test_2fa_without_the_password_step_is_refused(api: ApiClient) -> None:
    response = api.post(f"{R}/login/2fa", json={"code": "123456"})
    assert response.status_code == 401


def test_five_wrong_codes_lock_the_account(api: ApiClient, db: Session) -> None:
    admin, secret = make_staff(db, Role.ADMIN)
    login(api, admin.email, STAFF_PASSWORD)
    codes = [api.post(f"{R}/login/2fa", json={"code": "000000"}).status_code for _ in range(5)]
    assert codes == [401] * 5
    locked = api.post(f"{R}/login/2fa", json={"code": pyotp.TOTP(secret).now()})
    assert locked.status_code == 429


def test_a_recovery_code_works_once(api: ApiClient, db: Session) -> None:
    from app.core.security import hash_recovery_code

    admin, _ = make_staff(db, Role.ADMIN)
    db.add(RecoveryCode(user_id=admin.id, code_hash=hash_recovery_code("ABCD-2345")))
    db.commit()

    login(api, admin.email, STAFF_PASSWORD)
    assert api.post(f"{R}/login/2fa", json={"code": "abcd-2345"}).status_code == 200
    api.post(f"{R}/logout")
    login(api, admin.email, STAFF_PASSWORD)
    assert api.post(f"{R}/login/2fa", json={"code": "ABCD-2345"}).status_code == 401


def test_staff_secret_is_stored_encrypted(db: Session) -> None:
    admin, secret = make_staff(db, Role.ADMIN)
    db.expire_all()
    stored = reload_user(db, admin.email)
    assert stored is not None and stored.totp_secret is not None
    assert secret.encode() not in stored.totp_secret
    assert (
        crypto_for(db).decrypt_field(admin.id, "users", "totp_secret", admin.id, stored.totp_secret)
        == secret
    )


# --- TC-10: refresh rotation -------------------------------------------------------------------


def test_tc10_refresh_rotates_and_replay_revokes_everything(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    old_refresh = api.cookies.get("maxi_refresh")
    assert old_refresh

    assert api.post(f"{R}/refresh").status_code == 200
    new_refresh = api.cookies.get("maxi_refresh")
    assert new_refresh and new_refresh != old_refresh
    assert api.get("/api/v1/me").status_code == 200

    attacker = new_browser(api)
    attacker.cookies.set(
        "maxi_refresh", old_refresh, domain="testserver.local", path="/api/v1/auth"
    )
    assert attacker.post(f"{R}/refresh").status_code == 401

    assert len(audit_events(db, "refresh_reuse_detected")) == 1
    assert api.get("/api/v1/me").status_code == 401  # the legitimate session was revoked too
    assert api.post(f"{R}/refresh").status_code == 401


def test_refresh_without_a_cookie_is_unauthenticated(api: ApiClient) -> None:
    assert api.post(f"{R}/refresh").status_code == 401


def test_logout_revokes_only_this_session_and_logout_all_revokes_every_one(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    other = new_browser(api)
    login(api, EMAIL)
    login(other, EMAIL)

    assert api.post(f"{R}/logout").status_code == 200
    assert api.get("/api/v1/me").status_code == 401
    assert other.get("/api/v1/me").status_code == 200

    assert other.post(f"{R}/logout-all").status_code == 200
    assert other.get("/api/v1/me").status_code == 401


# --- TC-11: forgot and reset password ----------------------------------------------------------


def test_tc11_reset_flow(api: ApiClient, mailer: InMemoryMailer, db: Session) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)

    known = api.post(f"{R}/forgot-password", json={"email": EMAIL})
    unknown = api.post(f"{R}/forgot-password", json={"email": "ghost@example.com"})
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    assert len(mailer.of_kind(EmailKind.RESET_PASSWORD)) == 1  # only the real account

    token = mailer.last_token(EmailKind.RESET_PASSWORD, EMAIL)
    new_password = "a-brand-new-password-7"
    body = {"token": token, "password": new_password, "confirm_password": new_password}
    assert api.post(f"{R}/reset-password", json=body).status_code == 200
    assert api.post(f"{R}/reset-password", json=body).status_code == 400  # single use

    assert api.get("/api/v1/me").status_code == 401  # all sessions revoked
    assert login(api, EMAIL).status_code == 401  # old password gone
    assert login(api, EMAIL, new_password).status_code == 200
    assert len(mailer.of_kind(EmailKind.PASSWORD_CHANGED, EMAIL)) == 1
    assert len(audit_events(db, "password_reset")) == 1


def test_tc11_reset_link_expires_after_thirty_minutes(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    register_and_verify(api, mailer, EMAIL)
    api.post(f"{R}/forgot-password", json={"email": EMAIL})
    token = mailer.last_token(EmailKind.RESET_PASSWORD, EMAIL)
    row = db.scalar(select(OneTimeToken).where(OneTimeToken.type == "reset_password"))
    assert row is not None
    assert timedelta(minutes=29) < row.expires_at - datetime.now(UTC) <= timedelta(minutes=30)

    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)  # i.e. 31 minutes have passed
    db.commit()
    body = {"token": token, "password": "another-good-password-1"}
    body["confirm_password"] = body["password"]
    assert api.post(f"{R}/reset-password", json=body).status_code == 400


def test_a_weak_reset_password_does_not_burn_the_link(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    api.post(f"{R}/forgot-password", json={"email": EMAIL})
    token = mailer.last_token(EmailKind.RESET_PASSWORD, EMAIL)
    weak = {"token": token, "password": "1234567890", "confirm_password": "1234567890"}
    assert api.post(f"{R}/reset-password", json=weak).status_code == 400
    good = {
        "token": token,
        "password": "a-strong-password-77",
        "confirm_password": "a-strong-password-77",
    }
    assert api.post(f"{R}/reset-password", json=good).status_code == 200


def test_forgot_password_is_limited_to_three_per_hour(api: ApiClient) -> None:
    codes = [api.post(f"{R}/forgot-password", json={"email": EMAIL}).status_code for _ in range(4)]
    assert codes == [202, 202, 202, 429]


# --- TC-12: counsellor invitation --------------------------------------------------------------


def invite(admin_api: ApiClient, email: str = "priya@clinic.org") -> str:
    response = admin_api.post(
        "/api/v1/admin/counsellors", json={"email": email, "display_name": "Priya N"}
    )
    assert response.status_code == 201
    return str(response.json()["id"])


def admin_session(api: ApiClient, db: Session) -> None:
    admin, secret = make_staff(db, Role.ADMIN, email="boss@maxi.app")
    assert login_admin(api, admin, secret).status_code == 200


def test_tc12_counsellor_activation_then_totp_enrolment(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    admin_session(api, db)
    invite(api)
    counsellor = reload_user(db, "priya@clinic.org")
    assert counsellor is not None
    assert (counsellor.role, counsellor.status) == ("counsellor", "invited")
    assert counsellor.password_hash is None
    token = mailer.last_token(EmailKind.ACTIVATE_ACCOUNT, "priya@clinic.org")

    guest = new_browser(api)
    short = {"token": token, "password": "short-pass-1", "confirm_password": "short-pass-1"}
    assert guest.post(f"{R}/activate", json=short).status_code == 400  # staff need 14+
    body = {"token": token, "password": STAFF_PASSWORD, "confirm_password": STAFF_PASSWORD}
    activated = guest.post(f"{R}/activate", json=body)
    assert activated.status_code == 200
    assert activated.json()["status"] == "pending_2fa"
    assert reload_user(db, "priya@clinic.org").status == "pending_2fa"  # type: ignore[union-attr]
    assert guest.get("/api/v1/me").status_code == 401  # no session until TOTP is enrolled

    setup = guest.post(f"{R}/2fa/setup")
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    assert setup.json()["otpauth_uri"].startswith("otpauth://totp/")

    assert guest.post(f"{R}/2fa/confirm", json={"code": "000000"}).status_code == 401
    confirmed = guest.post(f"{R}/2fa/confirm", json={"code": pyotp.TOTP(secret).now()})
    assert confirmed.status_code == 200
    codes = confirmed.json()["recovery_codes"]
    assert len(codes) == 10 and len(set(codes)) == 10
    assert confirmed.json()["status"] == "active"

    assert guest.get("/api/v1/me").json()["role"] == "counsellor"
    db.expire_all()
    stored = db.scalars(select(RecoveryCode.code_hash)).all()
    assert len(stored) == 10 and not set(codes) & set(stored)  # only hashes are kept


def test_tc12_expired_invitation_is_rejected_and_resend_voids_the_old_link(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    admin_session(api, db)
    counsellor_id = invite(api)
    old = mailer.last_token(EmailKind.ACTIVATE_ACCOUNT, "priya@clinic.org")

    assert api.post(f"/api/v1/admin/counsellors/{counsellor_id}/resend").status_code == 200
    new = mailer.last_token(EmailKind.ACTIVATE_ACCOUNT, "priya@clinic.org")
    guest = new_browser(api)
    body = {"password": STAFF_PASSWORD, "confirm_password": STAFF_PASSWORD}
    assert guest.post(f"{R}/activate", json={"token": old, **body}).status_code == 400

    db.execute(update(OneTimeToken).values(expires_at=datetime.now(UTC) - timedelta(hours=1)))
    db.commit()
    assert guest.post(f"{R}/activate", json={"token": new, **body}).status_code == 400


def test_inviting_an_existing_email_is_refused(api: ApiClient, db: Session) -> None:
    admin_session(api, db)
    invite(api)
    again = api.post(
        "/api/v1/admin/counsellors", json={"email": "priya@clinic.org", "display_name": "Priya"}
    )
    assert again.status_code == 409


# --- TC-13: nobody becomes admin through the API -----------------------------------------------


def test_tc13_role_in_the_registration_body_is_rejected(api: ApiClient, db: Session) -> None:
    response = api.post(f"{R}/register", json=register_body(role="admin"))
    assert response.status_code == 400
    assert reload_user(db, EMAIL) is None


def test_tc13_create_admin_cli(db: Session, capsys: pytest.CaptureFixture[str]) -> None:
    from app.cli.__main__ import run_create_admin

    answers = iter(["a-long-admin-password-1", "a-long-admin-password-1"])
    assert run_create_admin("Boss@Maxi.app", prompt=lambda _: next(answers)) == 0

    admin = reload_user(db, "boss@maxi.app")
    assert admin is not None
    assert (admin.role, admin.status) == ("admin", "pending_2fa")
    assert db.get(UserKey, admin.id) is not None
    created = audit_events(db, "admin_created")
    assert len(created) == 1 and created[0].actor_role == "system"
    assert "a-long-admin-password-1" not in capsys.readouterr().out


def test_cli_rejects_short_passwords_and_mismatches(db: Session) -> None:
    from app.cli.__main__ import run_create_admin

    messages: list[str] = []
    short = iter(["too-short", "too-short"])
    assert run_create_admin("a@maxi.app", prompt=lambda _: next(short), out=messages.append) == 1
    assert "14" in messages[-1]
    differ = iter(["a-long-admin-password-1", "a-long-admin-password-2"])
    assert run_create_admin("a@maxi.app", prompt=lambda _: next(differ), out=messages.append) == 1
    assert reload_user(db, "a@maxi.app") is None


def test_a_new_admin_must_enrol_totp_before_getting_a_session(api: ApiClient, db: Session) -> None:
    from app.cli.__main__ import run_create_admin

    answers = iter([STAFF_PASSWORD, STAFF_PASSWORD])
    run_create_admin("boss@maxi.app", prompt=lambda _: next(answers))

    response = login(api, "boss@maxi.app", STAFF_PASSWORD)
    assert response.json()["status"] == "pending_2fa"
    assert api.get("/api/v1/me").status_code == 401
    secret = api.post(f"{R}/2fa/setup").json()["secret"]
    assert api.post(f"{R}/2fa/confirm", json={"code": pyotp.TOTP(secret).now()}).status_code == 200
    assert api.get("/api/v1/me").json()["status"] == "active"


# --- TC-14: deactivate and reactivate ----------------------------------------------------------


def test_tc14_deactivate_blocks_login_until_reactivated(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)

    assert (
        api.post("/api/v1/me/deactivate", json={"password": "wrong-password-1"}).status_code == 400
    )
    assert api.post("/api/v1/me/deactivate", json={"password": PASSWORD}).status_code == 200
    assert reload_user(db, EMAIL).status == "deactivated"  # type: ignore[union-attr]
    assert api.get("/api/v1/me").status_code == 401

    blocked = login(api, EMAIL)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "ACCOUNT_DEACTIVATED"

    bad = api.post(f"{R}/reactivate", json={"email": EMAIL, "password": "wrong-password-1"})
    assert bad.status_code == 401
    assert (
        api.post(f"{R}/reactivate", json={"email": EMAIL, "password": PASSWORD}).status_code == 200
    )
    assert api.get("/api/v1/me").json()["status"] == "active"
    assert login(api, EMAIL).status_code == 200
    assert len(audit_events(db, "account_deactivated")) == 1
    assert len(audit_events(db, "account_reactivated")) == 1


def test_reactivate_does_nothing_for_an_active_account(
    api: ApiClient, mailer: InMemoryMailer
) -> None:
    register_and_verify(api, mailer, EMAIL)
    response = api.post(f"{R}/reactivate", json={"email": EMAIL, "password": PASSWORD})
    assert response.status_code == 401


# --- TC-15: suspension -------------------------------------------------------------------------


def test_tc15_admin_suspends_and_reactivates_a_user(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    register_and_verify(api, mailer, EMAIL)
    student = new_browser(api)
    login(student, EMAIL)
    target = reload_user(db, EMAIL)
    assert target is not None

    admin_api = new_browser(api)
    admin_session(admin_api, db)
    path = f"/api/v1/admin/accounts/{target.id}/status"
    assert admin_api.patch(path, json={"status": "suspended"}).status_code == 400  # needs a reason
    done = admin_api.patch(path, json={"status": "suspended", "reason_code": "abuse"})
    assert done.status_code == 200

    assert student.get("/api/v1/me").status_code == 401  # sessions revoked
    blocked = login(student, EMAIL)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "ACCOUNT_SUSPENDED"
    suspended = audit_events(db, "account_suspended")
    assert suspended[0].meta == {"reason_code": "abuse"}  # a code only, never free text
    assert len(mailer.of_kind(EmailKind.ACCOUNT_STATUS, EMAIL)) == 1

    assert admin_api.patch(path, json={"status": "active"}).status_code == 200
    assert login(student, EMAIL).status_code == 200


def test_tc15_admin_cannot_suspend_themselves(api: ApiClient, db: Session) -> None:
    admin, secret = make_staff(db, Role.ADMIN, email="solo@maxi.app")
    login_admin(api, admin, secret)
    response = api.patch(
        f"/api/v1/admin/accounts/{admin.id}/status",
        json={"status": "suspended", "reason_code": "other"},
    )
    assert response.status_code == 409
    assert reload_user(db, "solo@maxi.app").status == "active"  # type: ignore[union-attr]


def test_a_suspended_admin_cannot_be_the_last_active_admin(api: ApiClient, db: Session) -> None:
    first, secret = make_staff(db, Role.ADMIN, email="one@maxi.app")
    second, _ = make_staff(db, Role.ADMIN, email="two@maxi.app")
    login_admin(api, first, secret)
    path = f"/api/v1/admin/accounts/{second.id}/status"
    assert (
        api.patch(path, json={"status": "suspended", "reason_code": "security"}).status_code == 200
    )
    # The acting admin is now the only active admin, and cannot suspend themselves.
    own = f"/api/v1/admin/accounts/{first.id}/status"
    assert (
        api.patch(own, json={"status": "suspended", "reason_code": "security"}).status_code == 409
    )


def test_unknown_account_id_is_404(api: ApiClient, db: Session) -> None:
    import uuid

    admin_session(api, db)
    path = f"/api/v1/admin/accounts/{uuid.uuid4()}/status"
    assert api.patch(path, json={"status": "active"}).status_code == 404


# --- TC-16: account deletion -------------------------------------------------------------------


def test_tc16_delete_requires_password_and_destroys_everything(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    import uuid

    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    user = reload_user(db, EMAIL)
    assert user is not None
    user_id, row_id = user.id, uuid.uuid4()
    leftover = crypto_for(db).encrypt_field(user_id, "journal_entries", "body", row_id, "my secret")

    refused = api.request(
        "DELETE", "/api/v1/me", json={"password": "wrong-password-1", "confirmation": "DELETE"}
    )
    assert refused.status_code == 400
    assert reload_user(db, EMAIL) is not None
    bad_word = api.request(
        "DELETE", "/api/v1/me", json={"password": PASSWORD, "confirmation": "delete"}
    )
    assert bad_word.status_code == 400

    done = api.request(
        "DELETE", "/api/v1/me", json={"password": PASSWORD, "confirmation": "DELETE"}
    )
    assert done.status_code == 200

    db.expire_all()
    assert reload_user(db, EMAIL) is None
    assert db.get(UserKey, user_id) is None
    assert db.get(Profile, user_id) is None
    assert db.get(DeletionTombstone, tombstone_hash(user_id)) is not None
    deleted = audit_events(db, "account_deleted")
    assert len(deleted) == 1 and deleted[0].actor_id is None
    assert deleted[0].target_hash is not None and str(user_id) not in str(deleted[0].meta)
    with pytest.raises(CryptoError):  # crypto-shredding: the old ciphertext is unreadable
        crypto_for(db).decrypt_field(user_id, "journal_entries", "body", row_id, leftover)

    assert login(api, EMAIL).status_code == 401
    assert len(mailer.of_kind(EmailKind.ACCOUNT_DELETED, EMAIL)) == 1
    assert api.get("/api/v1/me").status_code == 401


def test_admins_cannot_delete_their_account_through_the_api(api: ApiClient, db: Session) -> None:
    admin, secret = make_staff(db, Role.ADMIN)
    login_admin(api, admin, secret)
    response = api.request(
        "DELETE", "/api/v1/me", json={"password": STAFF_PASSWORD, "confirmation": "DELETE"}
    )
    assert response.status_code == 403


# --- profile and password change ---------------------------------------------------------------


def test_profile_read_and_validated_update(api: ApiClient, mailer: InMemoryMailer) -> None:
    register_and_verify(api, mailer, EMAIL)
    login(api, EMAIL)
    me = api.get("/api/v1/me").json()
    assert me["email"] == EMAIL and me["profile"]["timezone"] == "Asia/Kolkata"

    ok = api.patch(
        "/api/v1/me",
        json={
            "display_name": "  <b>Sharanya</b> ",
            "timezone": "Asia/Kolkata",
            "chat_retention_days": 90,
        },
    )
    assert ok.json()["profile"]["display_name"] == "Sharanya"  # HTML stripped (BR-05)
    assert ok.json()["profile"]["chat_retention_days"] == 90

    for bad in (
        {"display_name": "x" * 41},
        {"display_name": "<br>"},
        {"timezone": "Mars/Olympus"},
        {"language": "hi"},
        {"chat_retention_days": 14},
        {"onboarding_complete": False},
        {"role": "admin"},
    ):
        assert api.patch("/api/v1/me", json=bad).status_code == 400, bad


def test_changing_the_password_signs_out_other_sessions_only(
    api: ApiClient, mailer: InMemoryMailer, db: Session
) -> None:
    register_and_verify(api, mailer, EMAIL)
    other = new_browser(api)
    login(api, EMAIL)
    login(other, EMAIL)
    new_password = "my-shiny-new-password-3"
    body = {
        "current_password": PASSWORD,
        "new_password": new_password,
        "confirm_password": new_password,
    }

    wrong = api.post("/api/v1/me/password", json={**body, "current_password": "wrong-password-1"})
    assert wrong.status_code == 400
    assert api.post("/api/v1/me/password", json=body).status_code == 200

    assert api.get("/api/v1/me").status_code == 200
    assert other.get("/api/v1/me").status_code == 401
    assert login(new_browser(api), EMAIL, new_password).status_code == 200
    assert len(mailer.of_kind(EmailKind.PASSWORD_CHANGED, EMAIL)) == 1
    assert len(audit_events(db, "password_changed")) == 1


def test_a_login_upgrades_an_out_of_date_password_hash(api: ApiClient, db: Session) -> None:
    from argon2 import PasswordHasher

    user = make_user(db, "old@example.com")
    user.password_hash = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1).hash(PASSWORD)
    db.commit()

    assert login(api, "old@example.com").status_code == 200
    upgraded = reload_user(db, "old@example.com")
    assert upgraded is not None and upgraded.password_hash is not None
    assert "m=65536,t=3,p=4" in upgraded.password_hash
    assert upgraded.status == AccountStatus.ACTIVE
