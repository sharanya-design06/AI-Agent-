import uuid
from typing import Any, cast

from fastapi import APIRouter, Depends, Request
from python_multipart.multipart import (
    MultipartParser,
    parse_options_header,
)
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, require_role
from app.core.db import get_session
from app.core.errors import ApiError
from app.core.ratelimit import get_limiter
from app.models.enums import Role
from app.schemas.auth import MessageOut
from app.schemas.voice import VoiceAnalyzeOut
from app.services import voice

router = APIRouter(prefix="/voice", tags=["voice"])


@router.post("/analyze", response_model=VoiceAnalyzeOut)
async def analyze(
    request: Request,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> VoiceAnalyzeOut:
    get_limiter().hit("voice", str(current.user.id), 10, 3600)
    content_type = request.headers.get("content-type", "")
    _, options = parse_options_header(content_type)
    boundary = options.get(b"boundary")
    if not boundary:
        raise ApiError(400, "VALIDATION_ERROR", "A multipart recording is required.")

    audio = bytearray()
    mime_type = ""
    active = False
    headers: dict[bytes, bytes] = {}
    field = bytearray()
    value = bytearray()

    def on_part_begin() -> None:
        nonlocal active, headers, field, value
        active = False
        headers = {}
        field = bytearray()
        value = bytearray()

    def on_header_field(data: bytes, start: int, end: int) -> None:
        field.extend(data[start:end])

    def on_header_value(data: bytes, start: int, end: int) -> None:
        value.extend(data[start:end])

    def on_header_end() -> None:
        headers[bytes(field).lower()] = bytes(value).strip()
        field.clear()
        value.clear()

    def on_headers_finished() -> None:
        nonlocal active, mime_type
        disposition = headers.get(b"content-disposition", b"")
        _, params = parse_options_header(disposition)
        active = params.get(b"name") == b"file"
        if active:
            mime_type = headers.get(b"content-type", b"").decode("latin-1")

    def on_part_data(data: bytes, start: int, end: int) -> None:
        if active:
            audio.extend(data[start:end])
            if len(audio) > 2 * 1024 * 1024:
                raise ApiError(400, "VALIDATION_ERROR", "Recording is too large.")

    callbacks: dict[str, Any] = {
        "on_part_begin": on_part_begin,
        "on_header_field": on_header_field,
        "on_header_value": on_header_value,
        "on_header_end": on_header_end,
        "on_headers_finished": on_headers_finished,
        "on_part_data": on_part_data,
    }
    parser = MultipartParser(
        boundary,
        cast(Any, callbacks),
        max_size=2 * 1024 * 1024 + 64 * 1024,
    )
    try:
        async for chunk in request.stream():
            parser.write(chunk)
        parser.finalize()
        row = voice.analyze(
            session,
            current.user.id,
            bytes(audio),
            mime_type,
        )
        return VoiceAnalyzeOut.model_validate(row)
    except ApiError:
        raise
    except Exception as error:
        raise ApiError(400, "VALIDATION_ERROR", "A valid recording is required.") from error


@router.get("/labels", response_model=list[dict[str, str]])
def read_labels(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> list[dict[str, str]]:
    return voice.list_labels(session, current.user.id)


@router.delete("/labels/{label_id}", response_model=MessageOut)
def delete_label(
    label_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    voice.delete_label(session, current.user.id, label_id)
    return MessageOut(message="Voice label deleted")


@router.delete("/labels", response_model=MessageOut)
def clear_labels(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    voice.clear_labels(session, current.user.id)
    return MessageOut(message="Voice labels deleted")
