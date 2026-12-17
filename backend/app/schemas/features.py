from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MoodOut(BaseModel):
    id: str
    score: int
    tags: list[str]
    note: str | None
    created_at: datetime


class MoodTrendOut(BaseModel):
    date: str
    average: float
    count: int


class MoodInsightsOut(BaseModel):
    available: bool
    insight: str | None


class JournalIn(StrictBody):
    title: Annotated[str | None, Field(max_length=120)] = None
    body: Annotated[str, Field(min_length=1, max_length=10_000)]


class JournalOut(BaseModel):
    id: str
    title: str | None
    body: str
    created_at: datetime
    updated_at: datetime


class ExerciseOut(BaseModel):
    id: str
    type: Literal["breathing", "grounding"]
    title: str
    config: dict[str, object]
    version: int
    active: bool
    position: int


class CopingSessionIn(StrictBody):
    exercise_id: str
    completed: bool
    duration_seconds: Annotated[int, Field(ge=0, le=86_400)]


class CopingSessionOut(BaseModel):
    id: str
    exercise_id: str
    completed: bool
    duration_seconds: int
    created_at: datetime


class SharingGrantIn(StrictBody):
    counsellor_code: Annotated[str, Field(min_length=8, max_length=8)]
    window: Literal["7d", "30d", "90d", "ongoing"]


class SharingGrantOut(BaseModel):
    id: str
    counsellor_name: str
    window: str
    granted_at: datetime
    revoked_at: datetime | None = None


class CounsellorClientOut(BaseModel):
    grant_id: str
    label: str
    window: str
    granted_at: datetime


class MoodSummaryOut(BaseModel):
    grant_id: str
    window: str
    points: list[MoodTrendOut]
    weekly_average: float | None
    check_in_count: int


class AccountOut(BaseModel):
    id: str
    email: str
    role: str
    status: str


class CounsellorOut(BaseModel):
    id: str
    email: str
    display_name: str | None
    status: str


class ExerciseAdminIn(StrictBody):
    type: Literal["breathing", "grounding"]
    title: Annotated[str, Field(min_length=1, max_length=120)]
    config: dict[str, object]
    active: bool = True
    position: Annotated[int, Field(ge=0)]


class AdminMetricOut(BaseModel):
    accounts_by_status: dict[str, int | str]
    daily_active_users: int | str
    check_ins_per_day: int | str
    crisis_triggers_per_day: int | str
    reminder_delivery_success: str
    chat_latency_p50_ms: int | str
    chat_latency_p95_ms: int | str


class AuditLogOut(BaseModel):
    id: str
    occurred_at: datetime
    event: str
    actor_id: str | None
    actor_role: str
    target_hash: str | None


class HealthOut(BaseModel):
    database: str
    scheduler_heartbeat: datetime | None
    push_queue_depth: int
    lyzr_reachability: str
    email_provider: str
    error_rate_5xx: str
