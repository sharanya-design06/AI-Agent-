"""Request and response models for auth and account endpoints.

Every request model forbids unknown fields (SEC-05), so e.g. ``role`` can never be submitted.
Rules BR-01 to BR-05 are enforced here; the front end mirrors them for convenience only.
"""

import html
import re
from typing import Annotated, Literal
from zoneinfo import available_timezones

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    EmailStr,
    Field,
    ValidationInfo,
    field_validator,
)

from app.core.security import validate_password

MAX_PASSWORD = 128
_TAGS = re.compile(r"<[^>]*>")
_TIMEZONES = available_timezones()


def _normalise_email(value: object) -> object:
    return value.strip().lower() if isinstance(value, str) else value


# BR-01: valid format, max 254 characters, trimmed and lower-cased.
Email = Annotated[EmailStr, BeforeValidator(_normalise_email), Field(max_length=254)]
PasswordField = Annotated[str, Field(min_length=1, max_length=MAX_PASSWORD)]
TokenField = Annotated[str, Field(min_length=10, max_length=200)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RegisterIn(StrictModel):
    email: Email
    password: PasswordField
    confirm_password: PasswordField
    is_adult: bool

    @field_validator("password")
    @classmethod
    def _password_policy(cls, value: str, info: ValidationInfo) -> str:
        error = validate_password(value, str(info.data.get("email", "")), "user")
        if error:
            raise ValueError(error)
        return value

    @field_validator("confirm_password")
    @classmethod
    def _passwords_match(cls, value: str, info: ValidationInfo) -> str:
        if value != info.data.get("password"):
            raise ValueError("Passwords do not match.")
        return value

    @field_validator("is_adult")
    @classmethod
    def _must_be_adult(cls, value: bool) -> bool:
        if not value:
            raise ValueError("You must be 18 or older to use Maxi.")
        return value


class TokenIn(StrictModel):
    token: TokenField


class EmailIn(StrictModel):
    email: Email


class LoginIn(StrictModel):
    email: Email
    password: PasswordField


class CodeIn(StrictModel):
    code: Annotated[str, Field(min_length=1, max_length=32)]


class SetPasswordIn(StrictModel):
    """Reset and activation. The role-dependent password policy runs in the service."""

    token: TokenField
    password: PasswordField
    confirm_password: PasswordField

    @field_validator("confirm_password")
    @classmethod
    def _passwords_match(cls, value: str, info: ValidationInfo) -> str:
        if value != info.data.get("password"):
            raise ValueError("Passwords do not match.")
        return value


class ChangePasswordIn(StrictModel):
    current_password: PasswordField
    new_password: PasswordField
    confirm_password: PasswordField

    @field_validator("confirm_password")
    @classmethod
    def _passwords_match(cls, value: str, info: ValidationInfo) -> str:
        if value != info.data.get("new_password"):
            raise ValueError("Passwords do not match.")
        return value


class PasswordIn(StrictModel):
    password: PasswordField


class DeleteAccountIn(StrictModel):
    password: PasswordField
    confirmation: Literal["DELETE"]


class ProfilePatch(StrictModel):
    display_name: str | None = None
    timezone: str | None = None
    language: Literal["en"] | None = None  # Hindi stays disabled until translations exist
    companion_sound: bool | None = None
    push_show_text: bool | None = None
    chat_retention_days: Literal[7, 30, 90] | None = None
    onboarding_complete: Literal[True] | None = None

    @field_validator("display_name")
    @classmethod
    def _display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        # BR-05: HTML is stripped, 1-40 characters, shown only to the user.
        cleaned = html.unescape(_TAGS.sub("", value)).strip()
        if not 1 <= len(cleaned) <= 40:
            raise ValueError("Display name must be 1–40 characters.")
        return cleaned

    @field_validator("timezone")
    @classmethod
    def _timezone(cls, value: str | None) -> str | None:
        if value is not None and value not in _TIMEZONES:
            raise ValueError("Enter a valid time zone.")
        return value


class InviteCounsellorIn(StrictModel):
    email: Email
    display_name: str

    @field_validator("display_name")
    @classmethod
    def _display_name(cls, value: str) -> str:
        cleaned = html.unescape(_TAGS.sub("", value)).strip()
        if not 1 <= len(cleaned) <= 40:
            raise ValueError("Display name must be 1–40 characters.")
        return cleaned


class AccountStatusIn(StrictModel):
    status: Literal["suspended", "active"]
    reason_code: Literal["abuse", "security", "owner_request", "other"] | None = None


# --- responses ---------------------------------------------------------------------------------


class MessageOut(BaseModel):
    message: str


class SessionOut(BaseModel):
    role: str
    status: str
    onboarding_complete: bool


class TwoFactorSetupOut(BaseModel):
    secret: str
    otpauth_uri: str


class TwoFactorConfirmOut(SessionOut):
    recovery_codes: list[str]


class ProfileOut(BaseModel):
    display_name: str | None
    timezone: str
    language: str
    companion_sound: bool
    push_show_text: bool
    chat_retention_days: int
    onboarding_complete: bool


class MeOut(BaseModel):
    email: str
    role: str
    status: str
    profile: ProfileOut | None


class InvitedOut(BaseModel):
    id: str
    status: str
