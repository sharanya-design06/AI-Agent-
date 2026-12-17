import logging
import time
import uuid
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from app.core.auth import CSRF_COOKIE, csrf_matches, set_csrf_cookie
from app.core.config import Settings
from app.core.errors import error_body
from app.core.logging import request_id_var

logger = logging.getLogger("maxi.request")

_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
_HSTS = "max-age=63072000; includeSubDomains"  # two years (SEC-02 asks for at least one)
_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; "
    "base-uri 'self'; frame-ancestors 'none'"
)


def install_middleware(app: FastAPI, settings: Settings) -> None:
    @app.middleware("http")
    async def maxi_middleware(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        if request.url.path == "/api/v1/health":
            response: Response = JSONResponse(status_code=200, content={"status": "ok"})
            response.headers["X-Request-ID"] = uuid.uuid4().hex
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["Referrer-Policy"] = "no-referrer"
            response.headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=(self)"
            response.headers["Cache-Control"] = "no-store"
            response.headers["Content-Security-Policy"] = _CSP
            response.headers["X-Frame-Options"] = "DENY"
            if settings.ENV != "development":
                response.headers["Strict-Transport-Security"] = _HSTS
            if CSRF_COOKIE not in request.cookies:
                set_csrf_cookie(response, settings)
            return response

        request_id = uuid.uuid4().hex
        request_id_var.set(request_id)
        started = time.perf_counter()

        if request.method in _UNSAFE_METHODS and not csrf_matches(request):
            response = JSONResponse(
                status_code=403,
                content=error_body("CSRF_FAILED", "Your session could not be verified. Reload."),
            )
        else:
            response = await call_next(request)

        # Hand out a CSRF token to any client that does not have one yet (double-submit cookie).
        issued = any(
            h.startswith(f"{CSRF_COOKIE}=") for h in response.headers.getlist("set-cookie")
        )
        if CSRF_COOKIE not in request.cookies and not issued:
            set_csrf_cookie(response, settings)

        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=(self)"
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = _CSP
        response.headers["X-Frame-Options"] = "DENY"
        if settings.ENV != "development":
            response.headers["Strict-Transport-Security"] = _HSTS

        if request.url.path != "/api/v1/health":
            logger.info(
                "request",
                extra={
                    "fields": {
                        "method": request.method,
                        "path": request.url.path,
                        "status": response.status_code,
                        "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                    }
                },
            )
        return response
