from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.core.errors import ApiError
from app.main import create_app
from tests.conftest import ApiClient


def test_health_is_public_and_reveals_nothing(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_unknown_route_uses_error_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/nope")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def _app_with_probe_routes() -> FastAPI:
    app = create_app()

    class Body(BaseModel):
        email: str

    @app.post("/probe/validate")
    def validate(body: Body) -> None: ...

    @app.get("/probe/boom")
    def boom() -> None:
        raise RuntimeError("secret detail that must not leak")

    @app.get("/probe/limited")
    def limited() -> None:
        raise ApiError(429, "RATE_LIMITED", "Too many attempts.", extra={"retry_after_seconds": 60})

    return app


def test_validation_error_names_fields_but_never_echoes_values() -> None:
    client = ApiClient(_app_with_probe_routes(), raise_server_exceptions=False)
    payload = {"email": 123, "password": "hunter2-do-not-echo"}
    response = client.post("/probe/validate", json=payload)
    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert "email" in error["fields"]
    assert "hunter2-do-not-echo" not in response.text


def test_unhandled_exception_hides_internal_details() -> None:
    client = ApiClient(_app_with_probe_routes(), raise_server_exceptions=False)
    response = client.get("/probe/boom")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "secret detail" not in response.text
    assert "Traceback" not in response.text


def test_api_error_carries_extra_fields() -> None:
    client = ApiClient(_app_with_probe_routes(), raise_server_exceptions=False)
    response = client.get("/probe/limited")
    assert response.status_code == 429
    assert response.json()["error"]["retry_after_seconds"] == 60
