import uuid

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.crypto import (
    CryptoError,
    FieldCrypto,
    derive_kek,
    generate_dek,
    unwrap_dek,
    verify_kek,
    wrap_dek,
)
from app.models.user import User, UserKey

MASTER = "m" * 40
VERSION = 1


def make_user(db: Session) -> uuid.UUID:
    user = User(email=f"{uuid.uuid4()}@example.com", role="user", status="active")
    db.add(user)
    db.commit()
    return user.id


def test_wrap_and_unwrap_round_trip() -> None:
    kek, user_id, dek = derive_kek(MASTER, VERSION), uuid.uuid4(), generate_dek()
    wrapped = wrap_dek(kek, dek, user_id, VERSION)
    assert wrapped != dek
    assert unwrap_dek(kek, wrapped, user_id, VERSION) == dek


def test_wrapped_dek_is_bound_to_user_and_version() -> None:
    kek, user_id = derive_kek(MASTER, VERSION), uuid.uuid4()
    wrapped = wrap_dek(kek, generate_dek(), user_id, VERSION)
    with pytest.raises(CryptoError):
        unwrap_dek(kek, wrapped, uuid.uuid4(), VERSION)
    with pytest.raises(CryptoError):
        unwrap_dek(kek, wrapped, user_id, VERSION + 1)


def test_wrong_kek_cannot_unwrap() -> None:
    user_id = uuid.uuid4()
    wrapped = wrap_dek(derive_kek(MASTER, VERSION), generate_dek(), user_id, VERSION)
    with pytest.raises(CryptoError):
        unwrap_dek(derive_kek("x" * 40, VERSION), wrapped, user_id, VERSION)


def test_deks_are_random_and_256_bit() -> None:
    assert len(generate_dek()) == 32
    assert generate_dek() != generate_dek()


def test_kek_self_check_passes() -> None:
    verify_kek(MASTER, VERSION)


def test_encrypt_and_decrypt_round_trip(db: Session) -> None:
    user_id, row_id = make_user(db), uuid.uuid4()
    crypto = FieldCrypto(db, MASTER, VERSION)
    crypto.create_user_key(user_id)
    db.commit()

    blob = crypto.encrypt_field(user_id, "journal_entries", "body", row_id, "my private text")
    assert b"my private text" not in blob
    assert crypto.decrypt_field(user_id, "journal_entries", "body", row_id, blob) == (
        "my private text"
    )


def test_same_plaintext_encrypts_differently_each_time(db: Session) -> None:
    user_id, row_id = make_user(db), uuid.uuid4()
    crypto = FieldCrypto(db, MASTER, VERSION)
    crypto.create_user_key(user_id)
    a = crypto.encrypt_field(user_id, "t", "c", row_id, "same")
    b = crypto.encrypt_field(user_id, "t", "c", row_id, "same")
    assert a != b


def test_tampered_ciphertext_is_detected(db: Session) -> None:
    user_id, row_id = make_user(db), uuid.uuid4()
    crypto = FieldCrypto(db, MASTER, VERSION)
    crypto.create_user_key(user_id)
    blob = bytearray(crypto.encrypt_field(user_id, "t", "c", row_id, "hello"))
    blob[-1] ^= 0x01
    with pytest.raises(CryptoError):
        crypto.decrypt_field(user_id, "t", "c", row_id, bytes(blob))


def test_ciphertext_cannot_be_moved_to_another_field_or_row(db: Session) -> None:
    user_id, row_id = make_user(db), uuid.uuid4()
    crypto = FieldCrypto(db, MASTER, VERSION)
    crypto.create_user_key(user_id)
    blob = crypto.encrypt_field(user_id, "journal_entries", "body", row_id, "hello")
    for table, column, rid in [
        ("journal_entries", "title", row_id),
        ("todos", "body", row_id),
        ("journal_entries", "body", uuid.uuid4()),
    ]:
        with pytest.raises(CryptoError):
            crypto.decrypt_field(user_id, table, column, rid, blob)


def test_other_users_key_cannot_decrypt(db: Session) -> None:
    alice, bob, row_id = make_user(db), make_user(db), uuid.uuid4()
    crypto = FieldCrypto(db, MASTER, VERSION)
    crypto.create_user_key(alice)
    crypto.create_user_key(bob)
    blob = crypto.encrypt_field(alice, "t", "c", row_id, "secret")
    with pytest.raises(CryptoError):
        crypto.decrypt_field(bob, "t", "c", row_id, blob)


def test_truncated_ciphertext_is_rejected(db: Session) -> None:
    user_id = make_user(db)
    crypto = FieldCrypto(db, MASTER, VERSION)
    crypto.create_user_key(user_id)
    with pytest.raises(CryptoError):
        crypto.decrypt_field(user_id, "t", "c", uuid.uuid4(), b"short")


def test_destroying_the_user_key_shreds_all_ciphertext(db: Session) -> None:
    user_id, row_id = make_user(db), uuid.uuid4()
    crypto = FieldCrypto(db, MASTER, VERSION)
    crypto.create_user_key(user_id)
    db.commit()
    blob = crypto.encrypt_field(user_id, "t", "c", row_id, "forget me")

    key = db.get(UserKey, user_id)
    assert key is not None
    db.delete(key)
    db.commit()
    assert db.scalars(select(UserKey)).first() is None

    fresh = FieldCrypto(db, MASTER, VERSION)  # a new request has no cached key
    with pytest.raises(CryptoError):
        fresh.decrypt_field(user_id, "t", "c", row_id, blob)


def test_data_key_from_an_unavailable_kek_version_is_refused(db: Session) -> None:
    user_id = make_user(db)
    FieldCrypto(db, MASTER, 1).create_user_key(user_id)
    db.commit()
    with pytest.raises(CryptoError, match="KEK version"):
        FieldCrypto(db, MASTER, 2).encrypt_field(user_id, "t", "c", uuid.uuid4(), "x")
