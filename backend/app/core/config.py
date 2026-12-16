from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MIN_SECRET_LENGTH = 32
TLS_SSLMODES = ("sslmode=require", "sslmode=verify-ca", "sslmode=verify-full")


class Settings(BaseSettings):
    """All configuration comes from environment variables (spec Section 17.1)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ENV: Literal["development", "staging", "production"] = "development"
    FRONTEND_ORIGIN: str = "http://localhost:5173"

    DATABASE_URL: str
    JWT_SECRET: str = Field(min_length=MIN_SECRET_LENGTH)
    MASTER_KEK: str = Field(min_length=MIN_SECRET_LENGTH)
    KEK_VERSION: int = Field(default=1, ge=1)
    HMAC_PSEUDONYM_KEY: str = Field(min_length=MIN_SECRET_LENGTH)

    # Lyzr agent access (server only). Wired up in Phase 3.
    LYZR_API_KEY: str = ""
    LYZR_AGENT_ID: str = ""
    LYZR_BASE_URL: str = ""

    # Transactional email. Wired up in Phase 1.
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    MAIL_FROM: str = ""

    # Web Push. Wired up in Phase 5.
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_SUBJECT: str = ""

    @model_validator(mode="after")
    def require_tls_outside_development(self) -> Self:
        if self.ENV != "development" and not any(m in self.DATABASE_URL for m in TLS_SSLMODES):
            raise ValueError("DATABASE_URL must require TLS (sslmode=require) outside development")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
