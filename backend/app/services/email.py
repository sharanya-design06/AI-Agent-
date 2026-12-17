"""Transactional email over SMTP (spec Section 10.4).

Emails contain no wellness content. Failed sends are retried three times with back-off and
logged by event code only (never addresses, links or tokens).
"""

import logging
import smtplib
import ssl
import time
from collections.abc import Callable
from dataclasses import dataclass
from email.message import EmailMessage as MimeMessage
from enum import StrEnum
from typing import Protocol

from fastapi import Depends

from app.core.config import Settings, get_settings

logger = logging.getLogger("maxi.email")

MAX_ATTEMPTS = 3
BACKOFF_SECONDS = (1.0, 3.0)


class EmailKind(StrEnum):
    VERIFY_EMAIL = "verify_email"
    ALREADY_REGISTERED = "already_registered"
    RESET_PASSWORD = "reset_password"  # noqa: S105
    PASSWORD_CHANGED = "password_changed"  # noqa: S105
    ACTIVATE_ACCOUNT = "activate_account"
    ACCOUNT_STATUS = "account_status"
    ACCOUNT_DELETED = "account_deleted"


@dataclass(frozen=True)
class EmailMessage:
    to: str
    kind: EmailKind
    link: str | None = None


class Mailer(Protocol):
    def send(self, message: EmailMessage) -> None: ...


_TEMPLATES: dict[EmailKind, tuple[str, str]] = {
    EmailKind.VERIFY_EMAIL: (
        "Verify your Maxi email",
        "Welcome to Maxi. Please confirm your email address:\n\n{link}\n\n"
        "This link works for 24 hours. If you did not sign up, you can ignore this email.",
    ),
    EmailKind.ALREADY_REGISTERED: (
        "You already have a Maxi account",
        "Someone tried to register this email address, but it already has a Maxi account.\n\n"
        "If it was you, just log in. If you forgot your password, use 'Forgot password' "
        "on the login page.",
    ),
    EmailKind.RESET_PASSWORD: (
        "Reset your Maxi password",
        "Use this link to choose a new password:\n\n{link}\n\n"
        "It works once and expires in 30 minutes. If you did not ask for it, ignore this email.",
    ),
    EmailKind.PASSWORD_CHANGED: (
        "Your Maxi password was changed",
        "Your Maxi password was just changed and all other sessions were signed out.\n\n"
        "If this was not you, reset your password straight away.",
    ),
    EmailKind.ACTIVATE_ACCOUNT: (
        "You are invited to Maxi",
        "An administrator invited you to Maxi. Set your password here:\n\n{link}\n\n"
        "This link works once and expires in 72 hours.",
    ),
    EmailKind.ACCOUNT_STATUS: (
        "Your Maxi account status changed",
        "Your Maxi account status changed. Contact support if you have questions.",
    ),
    EmailKind.ACCOUNT_DELETED: (
        "Your Maxi account was deleted",
        "Your Maxi account and its data have been deleted. This cannot be undone.",
    ),
}


def render(message: EmailMessage) -> tuple[str, str]:
    subject, body = _TEMPLATES[message.kind]
    return subject, body.format(link=message.link or "")


class SmtpMailer:
    def __init__(self, settings: Settings, sleep: Callable[[float], None] = time.sleep) -> None:
        self._settings = settings
        self._sleep = sleep

    def _deliver(self, message: EmailMessage) -> None:
        s = self._settings
        subject, body = render(message)
        mime = MimeMessage()
        mime["From"], mime["To"], mime["Subject"] = s.MAIL_FROM, message.to, subject
        mime.set_content(body)
        with smtplib.SMTP(s.SMTP_HOST, s.SMTP_PORT, timeout=15) as smtp:
            if s.SMTP_HOST not in {"localhost", "127.0.0.1", "mailpit"}:
                # Real providers require STARTTLS even when the app runs in development.
                smtp.starttls(context=ssl.create_default_context())
            if s.SMTP_USER:
                smtp.login(s.SMTP_USER, s.SMTP_PASSWORD)
            smtp.send_message(mime)

    def send(self, message: EmailMessage) -> None:
        if not self._settings.SMTP_HOST:
            logger.warning("email_not_configured", extra={"fields": {"kind": message.kind.value}})
            return
        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                self._deliver(message)
                return
            except (OSError, smtplib.SMTPException):
                # Event code and attempt number only: addresses, links and tokens stay out of logs.
                logger.warning(
                    "email_send_failed",
                    extra={"fields": {"kind": message.kind.value, "attempt": attempt}},
                )
                if attempt < MAX_ATTEMPTS:
                    self._sleep(BACKOFF_SECONDS[attempt - 1])
        logger.error("email_gave_up", extra={"fields": {"kind": message.kind.value}})


def get_mailer(settings: Settings = Depends(get_settings)) -> Mailer:
    return SmtpMailer(settings)


def action_link(settings: Settings, path: str, token: str) -> str:
    return f"{settings.FRONTEND_ORIGIN.rstrip('/')}{path}?token={token}"
