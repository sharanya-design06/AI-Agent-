from enum import StrEnum


class Role(StrEnum):
    USER = "user"
    COUNSELLOR = "counsellor"
    ADMIN = "admin"


class AccountStatus(StrEnum):
    PENDING_VERIFICATION = "pending_verification"
    INVITED = "invited"
    PENDING_2FA = "pending_2fa"
    ACTIVE = "active"
    DEACTIVATED = "deactivated"
    SUSPENDED = "suspended"


class TokenType(StrEnum):
    VERIFY_EMAIL = "verify_email"
    RESET_PASSWORD = "reset_password"  # noqa: S105
    ACTIVATE_ACCOUNT = "activate_account"


class AuditEvent(StrEnum):
    """Security-relevant events (spec Section 10.7). Never carries user content."""

    REGISTER = "register"
    LOGIN_SUCCESS = "login_success"
    LOGIN_FAILED = "login_failed"
    REFRESH_REUSE_DETECTED = "refresh_reuse_detected"
    PASSWORD_RESET = "password_reset"  # noqa: S105
    PASSWORD_CHANGED = "password_changed"  # noqa: S105
    ADMIN_CREATED = "admin_created"
    COUNSELLOR_INVITED = "counsellor_invited"
    ACCOUNT_SUSPENDED = "account_suspended"
    ACCOUNT_REACTIVATED = "account_reactivated"
    ACCOUNT_DEACTIVATED = "account_deactivated"
    ACCOUNT_DELETED = "account_deleted"
    CONSENT_CHANGED = "consent_changed"
    EXPORT = "export"
    COUNSELLOR_VIEW = "counsellor_view"
    GRANT_CREATED = "grant_created"
    GRANT_REVOKED = "grant_revoked"
    TOOL_REJECTED = "tool_rejected"
    RETENTION_RUN = "retention_run"


def sql_in(values: type[StrEnum]) -> str:
    return ", ".join(f"'{v.value}'" for v in values)
