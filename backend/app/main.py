from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import get_settings
from app.core.crypto import verify_kek
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.middleware import install_middleware


def create_app() -> FastAPI:
    settings = get_settings()
    # Refuse to start if the key-encryption key cannot wrap and unwrap a test key (spec 4.1).
    verify_kek(settings.MASTER_KEK, settings.KEK_VERSION)
    configure_logging()

    app = FastAPI(
        title="Maxi API",
        version="0.1.0",
        # Interactive docs are development-only; production exposes no schema browser.
        docs_url="/docs" if settings.ENV == "development" else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.ENV == "development" else None,
    )
    install_middleware(app, settings)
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
