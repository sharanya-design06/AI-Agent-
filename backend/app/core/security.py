"""Password, token, TOTP and hashing helpers (SEC-01, SEC-09, SEC-10)."""

import hashlib
import hmac
import secrets
import uuid
from functools import lru_cache
from pathlib import Path

import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import get_settings
from app.models.enums import Role

# Argon2id: at least 64 MB memory, 3 iterations, 4 lanes (spec 10.1).
_hasher = PasswordHasher(time_cost=3, memory_cost=64 * 1024, parallelism=4)

USER_MIN_PASSWORD = 10
STAFF_MIN_PASSWORD = 14  # admin and counsellor (BR-02)
MAX_PASSWORD = 128
# BR-02 forbids the email local part inside the password. Very short local parts would
# reject almost every password, so the check starts at this length (assumption A-31).
MIN_LOCAL_PART_CHECK = 4
RECOVERY_CODE_COUNT = 10
_RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O/1/I/L lookalikes


@lru_cache
def _common_passwords() -> frozenset[str]:
    path = Path(__file__).with_name("common_passwords.txt")
    return frozenset(line.strip().lower() for line in path.read_text().splitlines() if line.strip())


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    """True when the stored hash uses out-of-date parameters (upgraded on login)."""
    return _hasher.check_needs_rehash(password_hash)


@lru_cache
def _dummy_hash() -> str:
    return hash_password("maxi-dummy-password-for-timing")


def burn_password_check(password: str) -> None:
    """Spend the same time as a real check so unknown emails are not detectable by timing."""
    verify_password(_dummy_hash(), password)


def validate_password(password: str, email: str, role: str) -> str | None:
    """Return an error message when the password breaks BR-02, otherwise None."""
    minimum = USER_MIN_PASSWORD if role == Role.USER else STAFF_MIN_PASSWORD
    if not minimum <= len(password) <= MAX_PASSWORD:
        return f"Password must be {minimum}–{MAX_PASSWORD} characters."
    if password.lower() in _common_passwords():
        return "That password is too common. Please choose another."
    local = email.split("@", 1)[0].lower()
    if len(local) >= MIN_LOCAL_PART_CHECK and local in password.lower():
        return "Password must not contain your email name."
    return None


# --- one-time tokens (verification, reset, activation) and sessions ---------------------------


def new_token() -> tuple[str, str]:
    """Return (raw token to send, SHA-256 hash to store). 32 random bytes."""
    raw = secrets.token_urlsafe(32)
    return raw, hash_token(raw)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


# --- keyed hashes (pseudonyms, IP hashes, tombstones) -----------------------------------------


def _hmac(purpose: str, value: str) -> str:
    key = get_settings().HMAC_PSEUDONYM_KEY.encode()
    return hmac.new(key, f"{purpose}|{value}".encode(), hashlib.sha256).hexdigest()


def ip_hash(ip: str) -> str:
    return _hmac("ip", ip)


def target_hash(user_id: uuid.UUID) -> str:
    return _hmac("user", str(user_id))


def tombstone_hash(user_id: uuid.UUID) -> str:
    return _hmac("tombstone", str(user_id))


def rate_limit_key(value: str) -> str:
    """Keyed hash so the in-memory limiter never holds raw emails or IPs."""
    return _hmac("rl", value.strip().lower())


# --- TOTP and recovery codes ------------------------------------------------------------------


def new_totp_secret() -> str:
    return pyotp.random_base32()


def totp_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name="Maxi")


def verify_totp(secret: str, code: str) -> bool:
    # valid_window=1 accepts one 30-second step either side (spec C-2).
    return bool(
        code.isdigit() and len(code) == 6 and pyotp.TOTP(secret).verify(code, valid_window=1)
    )


def new_recovery_codes() -> list[str]:
    def one() -> str:
        chars = "".join(secrets.choice(_RECOVERY_ALPHABET) for _ in range(8))
        return f"{chars[:4]}-{chars[4:]}"

    return [one() for _ in range(RECOVERY_CODE_COUNT)]


def hash_recovery_code(code: str) -> str:
    return hashlib.sha256(code.strip().upper().replace("-", "").encode()).hexdigest()
