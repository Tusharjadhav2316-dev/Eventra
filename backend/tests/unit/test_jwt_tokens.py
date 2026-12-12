from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.config import Settings
from app.core.exceptions import InvalidJWTConfigurationError, InvalidTokenError
from app.core.security import create_access_token, decode_access_token_subject

TEST_SECRET = "x9K!mP2$vL8#qR5@nT7^wZ4&cF1*jH6%"


def test_create_access_token_encodes_expected_claims_and_expiration() -> None:
    """Access token uses HS256, string sub, UTC iat, and configured exp."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=TEST_SECRET,
        jwt_algorithm="HS256",
        access_token_expire_minutes=45,
    )

    before = int(datetime.now(UTC).timestamp())
    token = create_access_token(subject=42, settings=settings)
    after = int(datetime.now(UTC).timestamp())

    header = jwt.get_unverified_header(token)
    assert header["alg"] == "HS256"

    payload = jwt.decode(token, TEST_SECRET, algorithms=["HS256"])
    assert payload["sub"] == "42"
    assert isinstance(payload["sub"], str)
    assert before <= payload["iat"] <= after
    assert payload["exp"] - payload["iat"] == 45 * 60


def test_create_access_token_omits_sensitive_and_authorization_claims() -> None:
    """JWT payload must never contain passwords, hashes, secrets, or role claims."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=TEST_SECRET,
        jwt_algorithm="HS256",
        access_token_expire_minutes=30,
    )

    token = create_access_token(subject="7", settings=settings)
    payload = jwt.decode(token, TEST_SECRET, algorithms=["HS256"])

    assert set(payload.keys()) == {"sub", "iat", "exp"}
    assert "password" not in payload
    assert "hashed_password" not in payload
    assert "role" not in payload


def test_create_access_token_rejects_invalid_signing_configuration() -> None:
    """Token creation fails safely when JWT signing configuration is invalid."""
    invalid_settings = Settings(
        _env_file=None,
        jwt_secret_key="",
        jwt_algorithm="HS256",
        access_token_expire_minutes=30,
    )

    with pytest.raises(InvalidJWTConfigurationError):
        create_access_token(subject=1, settings=invalid_settings)


def test_decode_access_token_subject_returns_user_id_for_valid_token() -> None:
    """Valid HS256 token decodes cleanly to integer user ID."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=TEST_SECRET,
        jwt_algorithm="HS256",
        access_token_expire_minutes=30,
    )
    token = create_access_token(subject=42, settings=settings)

    assert decode_access_token_subject(token, settings=settings) == 42


def test_decode_access_token_subject_rejects_unexpected_algorithm() -> None:
    """Tokens signed with non-HS256 algorithms (e.g., HS384 or none) are rejected."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=TEST_SECRET,
        jwt_algorithm="HS256",
        access_token_expire_minutes=30,
    )
    now = datetime.now(UTC)
    hs384_token = jwt.encode(
        {"sub": "1", "iat": now, "exp": now + timedelta(minutes=10)},
        TEST_SECRET,
        algorithm="HS384",
    )
    none_token = jwt.encode(
        {"sub": "1", "iat": now, "exp": now + timedelta(minutes=10)},
        key="",
        algorithm="none",
    )

    with pytest.raises(InvalidTokenError):
        decode_access_token_subject(hs384_token, settings=settings)
    with pytest.raises(InvalidTokenError):
        decode_access_token_subject(none_token, settings=settings)


@pytest.mark.parametrize("bad_sub", ["", "   ", "abc", "0", "-5", "01", 123])
def test_decode_access_token_subject_rejects_invalid_subject_claims(
    bad_sub: object,
) -> None:
    """Empty, non-integer, non-positive, or non-string sub claims must be rejected."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=TEST_SECRET,
        jwt_algorithm="HS256",
        access_token_expire_minutes=30,
    )
    now = datetime.now(UTC)
    token = jwt.encode(
        {"sub": bad_sub, "iat": now, "exp": now + timedelta(minutes=10)},
        TEST_SECRET,
        algorithm="HS256",
    )

    with pytest.raises(InvalidTokenError):
        decode_access_token_subject(token, settings=settings)
