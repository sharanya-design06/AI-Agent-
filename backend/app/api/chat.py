import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.agent.lyzr_client import LyzrClient
from app.api.deps import get_crypto
from app.core.auth import CurrentUser, require_role
from app.core.config import Settings, get_settings
from app.core.crypto import FieldCrypto
from app.core.db import get_session
from app.core.ratelimit import get_limiter
from app.models.enums import Role
from app.schemas.auth import MessageOut
from app.schemas.core import ChatMessageIn, ChatMessageOut, ChatResponseOut
from app.services import chat

router = APIRouter(prefix="/chat", tags=["chat"])


def get_lyzr_client(settings: Settings = Depends(get_settings)) -> LyzrClient:
    return LyzrClient(
        settings.LYZR_BASE_URL,
        settings.LYZR_API_KEY,
        settings.LYZR_AGENT_ID,
    )


@router.post("/messages", response_model=ChatResponseOut)
def send_message(
    body: ChatMessageIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
    client: LyzrClient = Depends(get_lyzr_client),
) -> ChatResponseOut:
    get_limiter().hit("chat", str(current.user.id), 30, 60)
    result = chat.send_message(
        session,
        crypto,
        client,
        current.user.id,
        current.user.role,
        body,
    )
    return ChatResponseOut.model_validate(result)


@router.get("/messages", response_model=list[ChatMessageOut])
def read_messages(
    limit: int = Query(default=30, ge=1, le=100),
    before: datetime | None = None,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> list[ChatMessageOut]:
    rows = chat.list_messages(session, crypto, current.user.id, limit, before)
    return [ChatMessageOut.model_validate(row) for row in rows]


@router.delete("/messages/{message_id}", response_model=MessageOut)
def delete_message(
    message_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    chat.delete_message(session, current.user.id, message_id)
    return MessageOut(message="Message deleted")


@router.delete("/messages", response_model=MessageOut)
def clear_messages(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    chat.clear_messages(session, current.user.id)
    return MessageOut(message="Chat cleared")


@router.post("/proposals/{proposal_id}/confirm", response_model=dict[str, object])
def confirm_proposal(
    proposal_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> dict[str, object]:
    return chat.confirm_proposal(session, crypto, current.user.id, proposal_id)


@router.post("/proposals/{proposal_id}/dismiss", response_model=MessageOut)
def dismiss_proposal(
    proposal_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    chat.dismiss_proposal(session, current.user.id, proposal_id)
    return MessageOut(message="Proposal dismissed")
