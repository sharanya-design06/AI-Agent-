import os

# Test-only values, set before the app is imported. Real secrets never live in the repository.
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://maxi:maxi@localhost:5432/maxi_test")
os.environ.setdefault("JWT_SECRET", "test-jwt-secret-0123456789abcdef0123456789")
os.environ.setdefault("MASTER_KEK", "test-master-kek-0123456789abcdef0123456789")
os.environ.setdefault("HMAC_PSEUDONYM_KEY", "test-hmac-key-0123456789abcdef0123456789")
os.environ.setdefault("ENV", "development")

from collections.abc import Iterator  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture(autouse=True)
def _fresh_settings() -> Iterator[None]:
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(), raise_server_exceptions=False)
