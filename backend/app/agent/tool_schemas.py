from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.core import ReminderIn, RoutineStepIn


class StrictTool(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SetCompanionActionArgs(StrictTool):
    action: Literal[
        "greet",
        "listen",
        "think",
        "comfort",
        "encourage",
        "celebrate",
        "guide_breathing",
        "rest",
    ]


class SuggestCopingStepArgs(StrictTool):
    step: Literal["breathing", "grounding", "journal", "walk", "water", "break"]


class StartBreathingArgs(StrictTool):
    pattern: Literal["box", "478", "simple"]
    minutes: Literal[1, 3, 5]


class StartGroundingArgs(StrictTool):
    pass


class RememberNoteArgs(StrictTool):
    note: Annotated[str, Field(min_length=1, max_length=200)]
    category: Literal["preference", "routine", "stressor", "coping"]


class CreateReminderArgs(ReminderIn):
    pass


class CreateTodoArgs(StrictTool):
    title: Annotated[str, Field(min_length=1, max_length=200)]
    due_at: datetime | None = None
    priority: Literal["low", "normal", "high"] = "normal"


class LogMoodArgs(StrictTool):
    score: Annotated[int, Field(ge=1, le=5)]
    tags: Annotated[list[str], Field(max_length=3)] = []

    @field_validator("tags")
    @classmethod
    def _tags(cls, value: list[str]) -> list[str]:
        allowed = {"exams", "assignments", "sleep", "social", "family", "money", "energy", "other"}
        if any(tag not in allowed for tag in value):
            raise ValueError("Unknown mood tag.")
        return value


class ProposeRoutineChangeArgs(StrictTool):
    routine_id: str
    step: RoutineStepIn


class ToolCall(BaseModel):
    name: str
    arguments: dict[str, object]


TOOL_SCHEMAS: dict[str, type[BaseModel]] = {
    "set_companion_action": SetCompanionActionArgs,
    "suggest_coping_step": SuggestCopingStepArgs,
    "start_breathing": StartBreathingArgs,
    "start_grounding": StartGroundingArgs,
    "remember_note": RememberNoteArgs,
    "create_reminder": CreateReminderArgs,
    "create_todo": CreateTodoArgs,
    "log_mood": LogMoodArgs,
    "propose_routine_change": ProposeRoutineChangeArgs,
}

STATE_CHANGING_TOOLS = {
    "create_reminder",
    "create_todo",
    "log_mood",
    "propose_routine_change",
}


def validate_tool_call(call: ToolCall) -> BaseModel:
    schema = TOOL_SCHEMAS.get(call.name)
    if schema is None:
        raise ValueError("unknown tool")
    arguments = {key: value for key, value in call.arguments.items() if value is not None}
    return schema.model_validate(arguments)
