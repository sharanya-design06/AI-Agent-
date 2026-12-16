"""Unit tests for security helpers, the rate limiter, email delivery and logging."""

import json
import logging
import smtplib

import pyotp
import pytest

from app.core.config import Settings
from app.core.errors import ApiError
from app.core.logging import JsonFormatter
from app.core.ratelimit import RateLimiter
from app.core.security import (
    burn_password_check,
    hash_password,
    hash_recovery_code,
    hash_token,
    needs_rehash,
    new_recovery_codes,
    new_token,
    new_totp_secret,
    validate_password,
    verify_password,
    verify_totp,
)
from app.models.enums import Role
from app.services.email import (
    BACKOFF_SECONDS,
    MAX_ATTEMPTS,
    EmailKind,
    EmailMessage,
    SmtpMailer,
    render,
)

# --- passwords -----------------------------------------------------------------------------------


def test_argon2id_hashes_with_the_required_parameters() -> None:
    hashed = hash_password("a-long-enough-password")
    assert hashed.startswith("$argon2id$")
    assert "m=65536,t=3,p=4" in hashed  # 64 MB, 3 iterations, 4 lanes (spec 10.1)
    assert verify_password(hashed, "a-long-enough-password")
    assert not verify_password(hashed, "another-password")
    assert not needs_rehash(hashed)


def test_hashes_are_salted() -> None:
    assert hash_password("same-password-1") != hash_password("same-password-1")


def test_garbage_hashes_fail_closed() -> None:
    assert not verify_password("not-a-hash", "whatever")
    burn_password_check("whatever")  # must not raise


@pytest.mark.parametrize(
    ("password", "role", "ok"),
    [
        ("exactly-10", Role.USER, True),
        ("too-short", Role.USER, False),
        ("x" * 128, Role.USER, True),
        ("x" * 129, Role.USER, False),
        ("only-13-chars", Role.ADMIN, False),
        ("exactly-14-chrs", Role.COUNSELLOR, True),
        ("1234567890", Role.USER, False),  # in the 10,000 most common
        ("QWERTYUIOP", Role.USER, False),  # case-insensitive
    ],
)
def test_password_policy_br02(password: str, role: Role, ok: bool) -> None:
    assert (validate_password(password, "someone@example.com", role) is None) == ok


def test_password_must_not_contain_the_email_name() -> None:
    assert validate_password("xx-sharanya-xx-1", "Sharanya@example.com", Role.USER)
    assert validate_password("a-different-pass-1", "sharanya@example.com", Role.USER) is None
    # Very short local parts would reject nearly everything, so they are not checked (A-31).
    assert validate_password("abcdefghij", "ab@example.com", Role.USER) is None


# --- tokens, TOTP, recovery codes --------------------------------------------------------------


def test_tokens_are_random_and_only_their_hash_is_kept() -> None:
    raw, digest = new_token()
    assert len(raw) >= 43  # 32 random bytes, url-safe encoded
    assert digest == hash_token(raw) and raw not in digest
    assert new_token()[0] != raw


def test_totp_accepts_one_step_of_drift_only() -> None:
    secret = new_totp_secret()
    totp = pyotp.TOTP(secret)
    assert verify_totp(secret, totp.now())
    assert not verify_totp(secret, "12345")
    assert not verify_totp(secret, "abcdef")
    now = 1_800_000_000
    assert pyotp.TOTP(secret).verify(totp.at(now - 30), for_time=now, valid_window=1)
    assert not pyotp.TOTP(secret).verify(totp.at(now - 90), for_time=now, valid_window=1)


def test_recovery_codes_are_ten_unique_and_case_insensitive_when_hashed() -> None:
    codes = new_recovery_codes()
    assert len(codes) == 10 and len(set(codes)) == 10
    assert all(len(c) == 9 and c[4] == "-" for c in codes)
    assert hash_recovery_code(codes[0].lower()) == hash_recovery_code(codes[0])
    assert hash_recovery_code("ABCD-2345") == hash_recovery_code("abcd2345")


# --- rate limiter --------------------------------------------------------------------------------


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_sliding_window_allows_n_hits_then_blocks_until_they_age_out() -> None:
    clock = FakeClock()
    limiter = RateLimiter(clock)
    for _ in range(3):
        limiter.hit("b", "k", 3, 60)
    with pytest.raises(ApiError) as blocked:
        limiter.hit("b", "k", 3, 60)
    assert blocked.value.status_code == 429
    assert blocked.value.extra["retry_after_seconds"] == 60

    clock.now += 61
    limiter.hit("b", "k", 3, 60)  # the window has moved on


def test_keys_and_buckets_are_independent() -> None:
    limiter = RateLimiter(FakeClock())
    limiter.hit("b", "alice", 1, 60)
    limiter.hit("b", "bob", 1, 60)
    limiter.hit("other", "alice", 1, 60)
    with pytest.raises(ApiError):
        limiter.hit("b", "alice", 1, 60)


def test_failures_lock_for_fifteen_minutes_then_release() -> None:
    clock = FakeClock()
    limiter = RateLimiter(clock)
    results = [limiter.record_failure("login", "k", 5, 900, 900) for _ in range(5)]
    assert results == [False] * 4 + [True]
    with pytest.raises(ApiError) as locked:
        limiter.ensure_not_locked("login", "k")
    assert locked.value.extra["retry_after_seconds"] == 900

    clock.now += 901
    limiter.ensure_not_locked("login", "k")


def test_failures_outside_the_window_do_not_add_up() -> None:
    clock = FakeClock()
    limiter = RateLimiter(clock)
    for _ in range(4):
        limiter.record_failure("login", "k", 5, 900, 900)
    clock.now += 1000
    assert limiter.record_failure("login", "k", 5, 900, 900) is False


def test_clearing_failures_unlocks() -> None:
    limiter = RateLimiter(FakeClock())
    for _ in range(5):
        limiter.record_failure("login", "k", 5, 900, 900)
    limiter.clear_failures("login", "k")
    limiter.ensure_not_locked("login", "k")


# --- email ---------------------------------------------------------------------------------------


def settings(env: str = "development") -> Settings:
    return Settings(
        _env_file=None,
        ENV=env,
        DATABASE_URL="postgresql+psycopg://u:p@db/maxi?sslmode=require",
        JWT_SECRET="j" * 32,
        MASTER_KEK="k" * 32,
        HMAC_PSEUDONYM_KEY="h" * 32,
        SMTP_HOST="smtp.example.com",
        SMTP_PORT=587,
        SMTP_USER="mailer",
        SMTP_PASSWORD="smtp-pass",
        MAIL_FROM="maxi@example.com",
    )


class FakeSmtp:
    instances: list["FakeSmtp"] = []
    failures_left = 0

    def __init__(self, host: str, port: int, timeout: float) -> None:
        self.host, self.port, self.tls, self.logged_in = host, port, False, False
        self.sent: list[object] = []
        FakeSmtp.instances.append(self)

    def __enter__(self) -> "FakeSmtp":
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def starttls(self, context: object) -> None:
        self.tls = True

    def login(self, user: str, password: str) -> None:
        self.logged_in = True

    def send_message(self, message: object) -> None:
        if FakeSmtp.failures_left > 0:
            FakeSmtp.failures_left -= 1
            raise smtplib.SMTPServerDisconnected("down")
        self.sent.append(message)


@pytest.fixture
def fake_smtp(monkeypatch: pytest.MonkeyPatch) -> type[FakeSmtp]:
    FakeSmtp.instances, FakeSmtp.failures_left = [], 0
    monkeypatch.setattr(smtplib, "SMTP", FakeSmtp)
    return FakeSmtp


def test_a_message_is_delivered_over_tls_outside_development(fake_smtp: type[FakeSmtp]) -> None:
    mailer = SmtpMailer(settings("production"), sleep=lambda _: None)
    mailer.send(EmailMessage("a@example.com", EmailKind.VERIFY_EMAIL, "https://x/verify?token=t"))
    server = fake_smtp.instances[0]
    assert server.tls and server.logged_in and len(server.sent) == 1


def test_development_skips_tls_for_a_local_mail_catcher(fake_smtp: type[FakeSmtp]) -> None:
    SmtpMailer(settings("development"), sleep=lambda _: None).send(
        EmailMessage("a@example.com", EmailKind.ACCOUNT_STATUS)
    )
    assert fake_smtp.instances[0].tls is False


def test_failed_sends_retry_three_times_with_backoff(
    fake_smtp: type[FakeSmtp], caplog: pytest.LogCaptureFixture
) -> None:
    pauses: list[float] = []
    fake_smtp.failures_left = 2
    mailer = SmtpMailer(settings(), sleep=pauses.append)
    mailer.send(EmailMessage("secret@example.com", EmailKind.RESET_PASSWORD, "https://x?token=zzz"))
    assert sum(len(s.sent) for s in fake_smtp.instances) == 1
    assert len(fake_smtp.instances) == 3 and pauses == list(BACKOFF_SECONDS)


def test_giving_up_after_three_attempts_logs_only_the_event_code(
    fake_smtp: type[FakeSmtp], caplog: pytest.LogCaptureFixture
) -> None:
    logger = logging.getLogger("maxi.email")
    logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger="maxi.email")
    fake_smtp.failures_left = 99
    try:
        SmtpMailer(settings(), sleep=lambda _: None).send(
            EmailMessage("secret@example.com", EmailKind.RESET_PASSWORD, "https://x?token=zzz")
        )
    finally:
        logger.removeHandler(caplog.handler)
    assert len(fake_smtp.instances) == MAX_ATTEMPTS
    text = " ".join(r.getMessage() + str(getattr(r, "fields", "")) for r in caplog.records)
    assert "email_gave_up" in text and "reset_password" in text
    assert "secret@example.com" not in text and "zzz" not in text


def test_unconfigured_smtp_does_not_crash(fake_smtp: type[FakeSmtp]) -> None:
    unconfigured = settings().model_copy(update={"SMTP_HOST": ""})
    SmtpMailer(unconfigured, sleep=lambda _: None).send(
        EmailMessage("a@example.com", EmailKind.ACCOUNT_STATUS)
    )
    assert fake_smtp.instances == []


@pytest.mark.parametrize("kind", list(EmailKind))
def test_every_email_renders_and_carries_no_wellness_content(kind: EmailKind) -> None:
    subject, body = render(EmailMessage("a@example.com", kind, "https://x/path?token=t"))
    text = (subject + body).lower()
    assert subject and body
    for word in ("mood", "journal", "chat", "feeling", "anxiety", "therapy", "diagnos"):
        assert word not in text


def test_suspension_email_gives_no_reason() -> None:
    _, body = render(EmailMessage("a@example.com", EmailKind.ACCOUNT_STATUS))
    assert body == "Your Maxi account status changed. Contact support if you have questions."


# --- logging ---------------------------------------------------------------------------------------


def test_logs_are_single_line_json_with_a_request_id() -> None:
    record = logging.LogRecord("maxi.request", logging.INFO, "f", 1, "request", None, None)
    record.fields = {"method": "GET", "path": "/api/v1/health", "status": 200}
    entry = json.loads(JsonFormatter().format(record))
    assert entry["message"] == "request" and entry["status"] == 200
    assert {"ts", "level", "logger", "request_id"} <= set(entry)
