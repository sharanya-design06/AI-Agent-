import json
from typing import Any

from pywebpush import WebPushException, webpush  # type: ignore[import-untyped]
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.core import PushSubscription


def send_push(
    session: Session,
    settings: Settings,
    subscription: PushSubscription,
    payload: dict[str, Any],
) -> bool:
    if not settings.VAPID_PRIVATE_KEY or not settings.VAPID_PUBLIC_KEY:
        return False
    try:
        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=json.dumps(payload, separators=(",", ":")),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
        )
        return True
    except WebPushException as error:
        if error.response is not None and error.response.status_code == 410:
            session.execute(delete(PushSubscription).where(PushSubscription.id == subscription.id))
        return False
