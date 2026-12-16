import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app

VALID = {
    "DATABASE_URL": "postgresql+psycopg://u:p@db:5432/maxi",
    "JWT_SECRET": "j" * 32,
    "MASTER_KEK": "k" * 32,
    "HMAC_PSEUDONYM_KEY": "h" * 32,
}


def build(**overrides: object) -> Settings:
    return Settings(_env_file=None, **{**VALID, **overrides})  # type: ignore[arg-type]


def test_loads_with_all_required_values() -> None:
    settings = build()
    assert settings.ENV == "development"
    assert settings.KEK_VERSION == 1


@pytest.mark.parametrize("name", ["DATABASE_URL", "JWT_SECRET", "MASTER_KEK", "HMAC_PSEUDONYM_KEY"])
def test_missing_required_value_fails_fast(name: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(name)
    values = {k: v for k, v in VALID.items() if k != name}
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **values)  # type: ignore[arg-type]


def test_short_secrets_are_rejected() -> None:
    with pytest.raises(ValidationError):
        build(JWT_SECRET="too-short")


def test_production_requires_tls_database_connection() -> None:
    with pytest.raises(ValidationError, match="TLS"):
        build(ENV="production")
    build(ENV="production", DATABASE_URL=VALID["DATABASE_URL"] + "?sslmode=require")


def test_api_docs_are_not_exposed_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("DATABASE_URL", VALID["DATABASE_URL"] + "?sslmode=require")
    app = create_app()
    assert app.openapi_url is None
    assert app.docs_url is None
