import os

# Test-only values, set before the app is imported. Real secrets never live in the repository.
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://maxi:maxi@localhost:5432/maxi_test")
os.environ.setdefault("JWT_SECRET", "test-jwt-secret-0123456789abcdef0123456789")
os.environ.setdefault("MASTER_KEK", "test-master-kek-0123456789abcdef0123456789")
os.environ.setdefault("HMAC_PSEUDONYM_KEY", "test-hmac-key-0123456789abcdef0123456789")
os.environ.setdefault("ENV", "development")

import re  # noqa: E402
import uuid  # noqa: E402
from collections.abc import Iterator  # noqa: E402
from typing import Any  # noqa: E402

import pyotp  # noqa: E402
import pytest  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import Engine, create_engine, select, text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from alembic import command  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.crypto import FieldCrypto  # noqa: E402
from app.core.ratelimit import get_limiter  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.enums import AccountStatus, Role  # noqa: E402
from app.models.user import Profile, User  # noqa: E402
from app.services.email import EmailKind, EmailMessage, get_mailer  # noqa: E402

PASSWORD = "correct-horse-battery-9"
STAFF_PASSWORD = "staff-correct-horse-battery-9"
CSRF = "maxi_csrf"
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


@pytest.fixture(autouse=True)
def _fresh_settings() -> Iterator[None]:
    get_settings.cache_clear()
    get_limiter().reset()
    yield
    get_settings.cache_clear()
    get_limiter().reset()


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(), raise_server_exceptions=False)


@pytest.fixture(scope="session")
def engine() -> Iterator[Engine]:
    """A real PostgreSQL schema built by running the Alembic migrations (up, down, up)."""
    cfg = Config("alembic.ini")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    engine = create_engine(os.environ["DATABASE_URL"])
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    with Session(engine, expire_on_commit=False) as session:
        yield session
    with engine.begin() as conn:
        tables = conn.execute(
            text("SELECT tablename FROM pg_tables WHERE schemaname='public'")
        ).scalars()
        names = ", ".join(t for t in tables if t not in {"alembic_version", "exercises"})
        conn.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))  # noqa: S608


class InMemoryMailer:
    def __init__(self) -> None:
        self.outbox: list[EmailMessage] = []

    def send(self, message: EmailMessage) -> None:
        self.outbox.append(message)

    def of_kind(self, kind: EmailKind, to: str | None = None) -> list[EmailMessage]:
        return [m for m in self.outbox if m.kind == kind and (to is None or m.to == to)]

    def last_token(self, kind: EmailKind, to: str) -> str:
        link = self.of_kind(kind, to)[-1].link
        assert link is not None
        match = re.search(r"token=([\w-]+)", link)
        assert match
        return match.group(1)


class ApiClient(TestClient):
    """A browser-like client: echoes the CSRF cookie in X-CSRF-Token on unsafe requests."""

    def request(self, method: str, url: str, **kwargs: Any) -> Any:  # type: ignore[override]
        send_csrf = kwargs.pop("csrf", True)
        if method.upper() in UNSAFE and send_csrf:
            if CSRF not in self.cookies:
                super().request("GET", "/api/v1/health")  # first visit hands out the cookie
            headers = dict(kwargs.pop("headers", None) or {})
            headers.setdefault("X-CSRF-Token", self.cookies.get(CSRF, ""))
            kwargs["headers"] = headers
        return super().request(method, url, **kwargs)


@pytest.fixture
def mailer() -> InMemoryMailer:
    return InMemoryMailer()


@pytest.fixture
def api(db: Session, mailer: InMemoryMailer) -> ApiClient:
    app = create_app()
    app.dependency_overrides[get_mailer] = lambda: mailer
    return ApiClient(app, raise_server_exceptions=False)


def new_browser(api: ApiClient) -> ApiClient:
    """A second, independent browser talking to the same app."""
    return ApiClient(api.app, raise_server_exceptions=False)


def crypto_for(db: Session) -> FieldCrypto:
    settings = get_settings()
    return FieldCrypto(db, settings.MASTER_KEK, settings.KEK_VERSION)


def make_user(
    db: Session,
    email: str | None = None,
    password: str = PASSWORD,
    role: Role = Role.USER,
    status: AccountStatus = AccountStatus.ACTIVE,
    onboarding_complete: bool = False,
) -> User:
    user = User(
        email=email or f"{uuid.uuid4().hex[:10]}@example.com",
        password_hash=hash_password(password),
        role=role,
        status=status,
    )
    db.add(user)
    db.flush()
    crypto_for(db).create_user_key(user.id)
    db.add(Profile(user_id=user.id, onboarding_complete=onboarding_complete))
    db.commit()
    return user


def make_staff(
    db: Session,
    role: Role = Role.ADMIN,
    email: str | None = None,
    password: str = STAFF_PASSWORD,
    status: AccountStatus = AccountStatus.ACTIVE,
    enrolled: bool = True,
) -> tuple[User, str]:
    """A counsellor/admin with TOTP already enrolled. Returns (user, base32 secret)."""
    user = make_user(db, email, password, role, status)
    secret = pyotp.random_base32()
    if enrolled:
        user.totp_secret = crypto_for(db).encrypt_field(
            user.id, "users", "totp_secret", user.id, secret
        )
        db.commit()
    return user, secret


def reload_user(db: Session, email: str) -> User | None:
    db.expire_all()
    return db.scalar(select(User).where(User.email == email))


def register_and_verify(
    api: ApiClient, mailer: InMemoryMailer, email: str, password: str = PASSWORD
) -> None:
    body = {"email": email, "password": password, "confirm_password": password, "is_adult": True}
    assert api.post("/api/v1/auth/register", json=body).status_code == 202
    token = mailer.last_token(EmailKind.VERIFY_EMAIL, email)
    assert api.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 200


def login(api: ApiClient, email: str, password: str = PASSWORD) -> Any:
    return api.post("/api/v1/auth/login", json={"email": email, "password": password})


def login_admin(api: ApiClient, user: User, secret: str, password: str = STAFF_PASSWORD) -> Any:
    assert login(api, user.email, password).status_code == 200
    return api.post("/api/v1/auth/login/2fa", json={"code": pyotp.TOTP(secret).now()})
