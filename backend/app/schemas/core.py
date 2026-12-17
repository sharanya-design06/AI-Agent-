import html
import re
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import Role

StrictModel = ConfigDict(extra="forbid")
_TAGS = re.compile(r"<[^>]*>")
_TIME_OF_DAY = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")
_INDIAN_PHONE = re.compile(r"^[6-9]\d{9}$")
MOOD_TAGS = {"exams", "assignments", "sleep", "social", "family", "money", "energy", "other"}
CONSENT_KEYS = Literal[
    "core_processing",
    "ai_chat",
    "voice_analysis",
    "push_notifications",
    "mood_insights",
    "counsellor_sharing",
    "pilot_research",
]
MEMORY_CATEGORIES = Literal["preference", "routine", "stressor", "coping"]


class StrictBody(BaseModel):
    model_config = StrictModel


def _clean_text(value: str) -> str:
    return html.unescape(_TAGS.sub("", value)).strip()


class ConsentChangeIn(StrictBody):
    granted: bool


class TrustedContactIn(StrictBody):
    name: Annotated[str, Field(min_length=1, max_length=60)]
    phone: Annotated[str, Field(min_length=10, max_length=15)]
    relationship: Annotated[str | None, Field(max_length=30)] = None

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        cleaned = _clean_text(value)
        if not 1 <= len(cleaned) <= 60:
            raise ValueError("Name must be 1–60 characters.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def _phone(cls, value: str) -> str:
        digits = re.sub(r"\D", "", value)
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        if len(digits) == 10 and _INDIAN_PHONE.fullmatch(digits):
            return f"+91{digits}"
        raise ValueError("Enter a valid Indian phone number.")

    @field_validator("relationship")
    @classmethod
    def _relationship(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = _clean_text(value)
        if len(cleaned) > 30:
            raise ValueError("Relationship must be at most 30 characters.")
        return cleaned or None


class MoodCheckinIn(StrictBody):
    score: Annotated[int, Field(ge=1, le=5)]
    note: Annotated[str | None, Field(max_length=280)] = None
    tags: Annotated[list[str], Field(max_length=3)] = []

    @field_validator("tags")
    @classmethod
    def _tags(cls, value: list[str]) -> list[str]:
        if any(tag not in MOOD_TAGS for tag in value):
            raise ValueError("Unknown mood tag.")
        return value


class ChatMessageIn(StrictBody):
    content: Annotated[str, Field(min_length=1, max_length=2000)]
    client_msg_id: Annotated[str, Field(min_length=1, max_length=64)]

    @field_validator("content")
    @classmethod
    def _trim(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty.")
        return cleaned


class JournalEntryIn(StrictBody):
    title: Annotated[str | None, Field(max_length=120)] = None
    body: Annotated[str, Field(min_length=1, max_length=10_000)]


class ReminderIn(StrictBody):
    kind: Literal["reminder", "alarm"]
    text: Annotated[str, Field(min_length=1, max_length=200)]
    remind_at: datetime
    repeat: Literal["none", "daily", "weekdays", "weekly"]

    @field_validator("remind_at")
    @classmethod
    def _future(cls, value: datetime) -> datetime:
        now = datetime.now(UTC)
        if value.tzinfo is None:
            raise ValueError("A time zone offset is required.")
        if value < now + timedelta(minutes=1):
            raise ValueError("Reminder time must be at least one minute in the future.")
        if value > now + timedelta(days=365):
            raise ValueError("Reminder time must be within one year.")
        return value


class TodoIn(StrictBody):
    title: Annotated[str, Field(min_length=1, max_length=200)]
    notes: Annotated[str | None, Field(max_length=1000)] = None
    due_at: datetime | None = None
    priority: Literal["low", "normal", "high"] = "normal"
    nudges_on: bool = True


class RoutineStepIn(StrictBody):
    time_of_day: str
    text: Annotated[str, Field(min_length=1, max_length=100)]
    days: Annotated[list[int], Field(min_length=1)]

    @field_validator("time_of_day")
    @classmethod
    def _time(cls, value: str) -> str:
        if not _TIME_OF_DAY.fullmatch(value):
            raise ValueError("Use HH:MM.")
        return value

    @field_validator("days")
    @classmethod
    def _days(cls, value: list[int]) -> list[int]:
        if any(day < 0 or day > 6 for day in value):
            raise ValueError("Days must be between 0 and 6.")
        return value


class RoutineIn(StrictBody):
    name: Annotated[str, Field(min_length=1, max_length=60)]
    steps: Annotated[list[RoutineStepIn], Field(min_length=1, max_length=20)]
    active: bool = True


class MemoryNoteIn(StrictBody):
    category: MEMORY_CATEGORIES
    note: Annotated[str, Field(min_length=1, max_length=200)]


class ChatCardOut(BaseModel):
    kind: Literal["crisis", "suggestion", "proposal"]
    title: str
    body: str
    action: dict[str, str] | None = None
    proposal: dict[str, str] | None = None
    proposal_id: str | None = None
    trusted_contact: dict[str, str | None] | None = None


class ChatResponseOut(BaseModel):
    type: Literal["reply", "crisis"]
    reply: str
    companion_action: str
    cards: list[ChatCardOut]


class ChatMessageOut(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime


class VoiceAnalysisIn(StrictBody):
    duration_seconds: Annotated[float, Field(gt=0, le=15)]
    size_bytes: Annotated[int, Field(gt=0, le=2 * 1024 * 1024)]
    mime_type: Literal["audio/webm", "audio/ogg", "audio/wav"]


class SharingGrantIn(StrictBody):
    counsellor_code: Annotated[str, Field(min_length=8, max_length=8)]
    window: Literal["7d", "30d", "90d", "ongoing"]


class ExerciseContentIn(StrictBody):
    type: Literal["breathing", "grounding"]
    title: Annotated[str, Field(min_length=1, max_length=120)]
    config: dict[str, object]
    active: bool = True
    position: Annotated[int, Field(ge=0)]


class ConsentOut(BaseModel):
    key: CONSENT_KEYS
    version: int
    text: str
    required: bool
    granted: bool


class MemoryOut(BaseModel):
    id: str
    category: MEMORY_CATEGORIES
    note: str
    created_at: datetime


class TrustedContactOut(BaseModel):
    name: str
    phone: str
    relationship: str | None


class ExportOut(BaseModel):
    profile: dict[str, object] | None
    consents: list[dict[str, object]]
    mood: list[dict[str, object]]
    journal: list[dict[str, object]]
    reminders: list[dict[str, object]]
    todos: list[dict[str, object]]
    routines: list[dict[str, object]]
    memory: list[dict[str, object]]
    voice_labels: list[dict[str, object]]
    chat: list[dict[str, object]]


def is_staff(role: str) -> bool:
    return role in {Role.ADMIN, Role.COUNSELLOR}
