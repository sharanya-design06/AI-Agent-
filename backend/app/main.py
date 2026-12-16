from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Maxi API",
        version="0.1.0",
        # Interactive docs are development-only; production exposes no schema browser.
        docs_url="/docs" if settings.ENV == "development" else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.ENV == "development" else None,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.FRONTEND_ORIGIN],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )
    register_error_handlers(app)
    app.include_router(api_router)
    return app


app = create_app()
