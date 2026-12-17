from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ReminderParseIn(StrictBody):
    text: Annotated[str, Field(min_length=1, max_length=200)]


class ReminderIn(StrictBody):
    kind: Literal["reminder", "alarm"]
    text: Annotated[str, Field(min_length=1, max_length=200)]
    remind_at: datetime
    repeat: Literal["none", "daily", "weekdays", "weekly"]


class ReminderOut(BaseModel):
    id: str
    kind: str
    text: str
    remind_at: datetime
    repeat: str
    next_fire_at: datetime
    status: str


class TodoIn(StrictBody):
    title: Annotated[str, Field(min_length=1, max_length=200)]
    notes: Annotated[str | None, Field(max_length=1000)] = None
    due_at: datetime | None = None
    priority: Literal["low", "normal", "high"] = "normal"
    nudges_on: bool = True


class TodoOut(BaseModel):
    id: str
    title: str
    notes: str | None
    due_at: datetime | None
    priority: str
    nudges_on: bool
    completed_at: datetime | None


class RoutineStepIn(StrictBody):
    time_of_day: Annotated[str, Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")]
    text: Annotated[str, Field(min_length=1, max_length=100)]
    days: Annotated[list[int], Field(min_length=1, max_length=7)]

    @field_validator("days")
    @classmethod
    def _days(cls, value: list[int]) -> list[int]:
        if any(day < 0 or day > 6 for day in value):
            raise ValueError("Days must be between 0 and 6.")
        return value


class RoutineIn(StrictBody):
    name: Annotated[str, Field(min_length=1, max_length=60)]
    active: bool = True
    steps: Annotated[list[RoutineStepIn], Field(min_length=1, max_length=20)]


class RoutineStepOut(BaseModel):
    id: str
    time_of_day: str
    text: str
    days: list[int]
    position: int
    next_fire_at: datetime


class RoutineOut(BaseModel):
    id: str
    name: str
    active: bool
    steps: list[RoutineStepOut]


class PushSubscriptionIn(StrictBody):
    endpoint: Annotated[str, Field(min_length=1, max_length=2048)]
    p256dh: Annotated[str, Field(min_length=1, max_length=255)]
    auth: Annotated[str, Field(min_length=1, max_length=255)]


class SnoozeIn(StrictBody):
    minutes: Literal[5, 10]
