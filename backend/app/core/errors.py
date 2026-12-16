import logging
from typing import Any, cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("maxi.errors")

# Codes from spec Section 10.8. Endpoints raise ApiError for anything more specific.
_DEFAULT_CODES: dict[int, str] = {
    400: "VALIDATION_ERROR",
    401: "UNAUTHENTICATED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "NOT_FOUND",
    409: "CONFLICT",
    422: "UNPROCESSABLE",
    429: "RATE_LIMITED",
    503: "UPSTREAM_UNAVAILABLE",
}
_DEFAULT_MESSAGES: dict[int, str] = {
    401: "Please log in to continue.",
    403: "You do not have access.",
    404: "Not found.",
    405: "Not found.",
    429: "Too many attempts. Try again later.",
}


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        fields: dict[str, str] | None = None,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(code)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.fields = fields
        self.extra = extra or {}


def error_body(
    code: str,
    message: str,
    fields: dict[str, str] | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {"code": code, "message": message}
    if fields:
        body["fields"] = fields
    body.update(extra or {})
    return {"error": body}


async def _api_error(_: Request, exc: Exception) -> JSONResponse:
    error = cast(ApiError, exc)
    return JSONResponse(
        status_code=error.status_code,
        content=error_body(error.code, error.message, error.fields, error.extra),
    )


async def _validation_error(_: Request, exc: Exception) -> JSONResponse:
    # Only field names and messages are returned; submitted values are never echoed.
    errors = cast(RequestValidationError, exc).errors()
    fields = {
        str(err["loc"][-1]): str(err["msg"]).removeprefix("Value error, ")
        for err in errors
        if err["loc"]
    }
    return JSONResponse(
        status_code=400,
        content=error_body("VALIDATION_ERROR", "Please check the highlighted fields.", fields),
    )


async def _http_error(_: Request, exc: Exception) -> JSONResponse:
    status = cast(StarletteHTTPException, exc).status_code
    code = _DEFAULT_CODES.get(status, "INTERNAL_ERROR")
    message = _DEFAULT_MESSAGES.get(status, "Request could not be completed.")
    return JSONResponse(status_code=status, content=error_body(code, message))


async def _unhandled_error(_: Request, exc: Exception) -> JSONResponse:
    # Log the exception type only; messages and tracebacks may contain personal content.
    logger.error("unhandled_error type=%s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content=error_body("INTERNAL_ERROR", "Something went wrong. Your data is safe."),
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, _api_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(StarletteHTTPException, _http_error)
    app.add_exception_handler(Exception, _unhandled_error)
