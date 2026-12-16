"""Encryption service (spec Section 10.3, SEC-12, SEC-13).

Layout of every blob produced here: ``nonce (12 bytes) || AES-256-GCM ciphertext+tag``.

* Each user has a random 256-bit data key (DEK), stored only *wrapped* by the key-encryption
  key (KEK) in ``user_keys``.
* BR-25 fields are encrypted with the user's DEK, authenticated against ``table|column|row_id``
  so a ciphertext cannot be moved to another field or row.
* Deleting the ``user_keys`` row destroys the DEK, which makes all of the user's ciphertext
  permanently unreadable (crypto-shredding).
"""

import os
import uuid

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy.orm import Session

from app.models.user import UserKey

KEY_BYTES = 32
NONCE_BYTES = 12


class CryptoError(Exception):
    """Raised for any key or decryption failure. Messages never contain key material or data."""


def derive_kek(master: str, version: int) -> bytes:
    """Derive the 256-bit KEK for ``version`` from the MASTER_KEK secret."""
    return HKDF(
        algorithm=hashes.SHA256(),
        length=KEY_BYTES,
        salt=None,
        info=f"maxi-kek-v{version}".encode(),
    ).derive(master.encode())


def generate_dek() -> bytes:
    return os.urandom(KEY_BYTES)


def _seal(key: bytes, plaintext: bytes, aad: bytes) -> bytes:
    nonce = os.urandom(NONCE_BYTES)
    return nonce + AESGCM(key).encrypt(nonce, plaintext, aad)


def _open(key: bytes, blob: bytes, aad: bytes) -> bytes:
    if len(blob) < NONCE_BYTES + 16:
        raise CryptoError("ciphertext is malformed")
    try:
        return AESGCM(key).decrypt(blob[:NONCE_BYTES], blob[NONCE_BYTES:], aad)
    except InvalidTag:
        raise CryptoError("ciphertext failed authentication") from None


def _dek_aad(user_id: uuid.UUID, kek_version: int) -> bytes:
    return f"dek|{user_id}|{kek_version}".encode()


def wrap_dek(kek: bytes, dek: bytes, user_id: uuid.UUID, kek_version: int) -> bytes:
    return _seal(kek, dek, _dek_aad(user_id, kek_version))


def unwrap_dek(kek: bytes, wrapped: bytes, user_id: uuid.UUID, kek_version: int) -> bytes:
    return _open(kek, wrapped, _dek_aad(user_id, kek_version))


def field_aad(table: str, column: str, row_id: uuid.UUID | str) -> bytes:
    return f"{table}|{column}|{row_id}".encode()


def verify_kek(master: str, version: int) -> None:
    """Start-up self-check (spec 4.1): wrap and unwrap a test key or refuse to start."""
    kek = derive_kek(master, version)
    probe_user = uuid.uuid4()
    dek = generate_dek()
    try:
        ok = unwrap_dek(kek, wrap_dek(kek, dek, probe_user, version), probe_user, version) == dek
    except CryptoError:
        ok = False
    if not ok:
        raise CryptoError("KEK self-test failed; refusing to start")


class FieldCrypto:
    """Per-request encryption helper.

    Decrypted DEKs live only in this object's cache, which is discarded with the request,
    and are never logged.
    """

    def __init__(self, session: Session, master_kek: str, kek_version: int) -> None:
        self._session = session
        self._kek_version = kek_version
        self._kek = derive_kek(master_kek, kek_version)
        self._deks: dict[uuid.UUID, bytes] = {}

    def create_user_key(self, user_id: uuid.UUID) -> None:
        """Generate and store a new wrapped DEK for the user."""
        dek = generate_dek()
        self._session.add(
            UserKey(
                user_id=user_id,
                wrapped_dek=wrap_dek(self._kek, dek, user_id, self._kek_version),
                kek_version=self._kek_version,
            )
        )
        self._deks[user_id] = dek

    def _dek(self, user_id: uuid.UUID) -> bytes:
        cached = self._deks.get(user_id)
        if cached is not None:
            return cached
        row = self._session.get(UserKey, user_id)
        if row is None:
            raise CryptoError("no data key for this user")
        if row.kek_version != self._kek_version:
            raise CryptoError("data key was wrapped with an unavailable KEK version")
        dek = unwrap_dek(self._kek, row.wrapped_dek, user_id, row.kek_version)
        self._deks[user_id] = dek
        return dek

    def forget(self, user_id: uuid.UUID) -> None:
        self._deks.pop(user_id, None)

    def encrypt_field(
        self,
        user_id: uuid.UUID,
        table: str,
        column: str,
        row_id: uuid.UUID | str,
        plaintext: str,
    ) -> bytes:
        return _seal(self._dek(user_id), plaintext.encode(), field_aad(table, column, row_id))

    def decrypt_field(
        self,
        user_id: uuid.UUID,
        table: str,
        column: str,
        row_id: uuid.UUID | str,
        ciphertext: bytes,
    ) -> str:
        return _open(self._dek(user_id), ciphertext, field_aad(table, column, row_id)).decode()
