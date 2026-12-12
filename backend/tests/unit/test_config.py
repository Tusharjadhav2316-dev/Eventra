import pytest

from app.core.config import Settings, validate_jwt_settings
from app.core.exceptions import InvalidJWTConfigurationError

VALID_SECRET = "x9K!mP2$vL8#qR5@nT7^wZ4&cF1*jH6%"


def test_validate_jwt_settings_accepts_strong_configuration() -> None:
    """A strong >=32-char secret, HS256 algorithm, and positive TTL are accepted."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=VALID_SECRET,
        jwt_algorithm="HS256",
        access_token_expire_minutes=60,
    )

    secret, algorithm, expire_minutes = validate_jwt_settings(settings)
    assert secret == VALID_SECRET
    assert algorithm == "HS256"
    assert expire_minutes == 60


def test_settings_repr_does_not_leak_jwt_secret() -> None:
    """String representation of Settings must never expose the signing secret."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=VALID_SECRET,
    )

    assert VALID_SECRET not in repr(settings)
    assert VALID_SECRET not in str(settings)


@pytest.mark.parametrize(
    "bad_secret",
    [
        "",
        "   ",
        "too-short-secret",
        "a" * 32,
        "change_me_generate_a_secure_random_secret",
        "secret",
    ],
)
def test_validate_jwt_settings_rejects_missing_empty_or_weak_secret(
    bad_secret: str,
) -> None:
    """Absent, empty, short, repeated-char, or placeholder secrets must fail safely."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=bad_secret,
        jwt_algorithm="HS256",
        access_token_expire_minutes=30,
    )

    with pytest.raises(InvalidJWTConfigurationError) as exc_info:
        validate_jwt_settings(settings)

    if bad_secret.strip():
        assert bad_secret not in str(exc_info.value)


@pytest.mark.parametrize("bad_algorithm", ["none", "HS384", "RS256", ""])
def test_validate_jwt_settings_rejects_unsupported_algorithm(
    bad_algorithm: str,
) -> None:
    """Only HS256 is permitted as the JWT signing algorithm."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=VALID_SECRET,
        jwt_algorithm=bad_algorithm,
        access_token_expire_minutes=30,
    )

    with pytest.raises(InvalidJWTConfigurationError):
        validate_jwt_settings(settings)


@pytest.mark.parametrize("bad_minutes", [0, -1, -60, 100_000])
def test_validate_jwt_settings_rejects_non_positive_or_excessive_expiration(
    bad_minutes: int,
) -> None:
    """Expiration minutes must be a positive, sensible duration."""
    settings = Settings(
        _env_file=None,
        jwt_secret_key=VALID_SECRET,
        jwt_algorithm="HS256",
        access_token_expire_minutes=bad_minutes,
    )

    with pytest.raises(InvalidJWTConfigurationError):
        validate_jwt_settings(settings)
