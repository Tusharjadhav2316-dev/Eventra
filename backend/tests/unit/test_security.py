from app.core.security import hash_password, verify_password


def test_hash_password_produces_argon2_hash_different_from_plaintext() -> None:
    """Password hashing must use Argon2 and never return plaintext."""
    raw = "StrongPassword123!"
    hashed = hash_password(raw)

    assert hashed != raw
    assert hashed.startswith("$argon2")


def test_verify_password_matches_original_and_rejects_wrong_password() -> None:
    """Stored Argon2 hash must verify against original password and reject others."""
    raw = "StrongPassword123!"
    hashed = hash_password(raw)

    assert verify_password(raw, hashed) is True
    assert verify_password("WrongPassword123!", hashed) is False
