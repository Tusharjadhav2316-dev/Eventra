from datetime import UTC, datetime

import jwt
import pytest

from app.core.config import Settings
from app.core.exceptions import InvalidJWTConfigurationError
from app.core.security import create_access_token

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
