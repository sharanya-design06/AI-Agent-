import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_crypto
from app.core.auth import CurrentUser, require_role
from app.core.crypto import FieldCrypto
from app.core.db import get_session
from app.models.enums import Role
from app.schemas.auth import MessageOut
from app.schemas.core import (
    ConsentChangeIn,
    ConsentOut,
    MemoryOut,
    TrustedContactIn,
    TrustedContactOut,
)
from app.services import privacy

consents_router = APIRouter(prefix="/consents", tags=["consents"])
memory_router = APIRouter(prefix="/companion/memory", tags=["companion"])
trusted_router = APIRouter(prefix="/trusted-contact", tags=["trusted-contact"])


@consents_router.get("", response_model=list[ConsentOut])
def read_consents(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> list[ConsentOut]:
    rows = privacy.list_consents(session, current.user.id)
    return [ConsentOut.model_validate(row) for row in rows]


@consents_router.put("/{key}", response_model=ConsentOut)
def update_consent(
    key: str,
    body: ConsentChangeIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> ConsentOut:
    row = privacy.change_consent(
        session,
        current.user.id,
        key,
        body.granted,
        actor_role=current.user.role,
    )
    return ConsentOut.model_validate(row)


@memory_router.get("", response_model=list[MemoryOut])
def read_memory(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> list[MemoryOut]:
    rows = privacy.list_memory(session, crypto, current.user.id)
    return [MemoryOut.model_validate(row) for row in rows]


@memory_router.delete("/{memory_id}", response_model=MessageOut)
def delete_memory(
    memory_id: uuid.UUID,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    privacy.delete_memory(session, current.user.id, memory_id)
    return MessageOut(message="Memory deleted")


@memory_router.delete("", response_model=MessageOut)
def clear_memory(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    privacy.clear_memory(session, current.user.id)
    return MessageOut(message="Companion memory cleared")


@trusted_router.get("", response_model=TrustedContactOut | None)
def read_trusted_contact(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> TrustedContactOut | None:
    row = privacy.get_trusted_contact(session, crypto, current.user.id)
    return TrustedContactOut.model_validate(row) if row else None


@trusted_router.put("", response_model=TrustedContactOut)
def update_trusted_contact(
    body: TrustedContactIn,
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
    crypto: FieldCrypto = Depends(get_crypto),
) -> TrustedContactOut:
    row = privacy.put_trusted_contact(session, crypto, current.user.id, body)
    return TrustedContactOut.model_validate(row)


@trusted_router.delete("", response_model=MessageOut)
def delete_trusted_contact(
    current: CurrentUser = require_role(Role.USER),
    session: Session = Depends(get_session),
) -> MessageOut:
    privacy.delete_trusted_contact(session, current.user.id)
    return MessageOut(message="Trusted contact deleted")
