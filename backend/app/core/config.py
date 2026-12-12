from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.exceptions import InvalidJWTConfigurationError

MIN_JWT_SECRET_BYTES = 32
MIN_JWT_SECRET_UNIQUE_CHARS = 8
SUPPORTED_JWT_ALGORITHM = "HS256"
MAX_ACCESS_TOKEN_EXPIRE_MINUTES = 43_200
_KNOWN_WEAK_SECRETS = frozenset(
    {
        "secret",
        "changeme",
        "change_me",
        "change_me_generate_a_secure_random_secret",
        "your_jwt_secret_key_here",
        "your-secret-key",
        "test-secret",
        "dev-secret",
        "password",
    }
)


class Settings(BaseSettings):
    """Application settings loaded from environment variables or a local .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Eventra"
    app_env: str = "development"
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])

    database_url: str = ""
    test_database_url: str = ""

    jwt_secret_key: str = Field(default="", repr=False)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30


def validate_jwt_settings(settings: Settings) -> tuple[str, str, int]:
    """Validate JWT signing configuration without leaking secret values in errors."""
    secret = settings.jwt_secret_key
    stripped = secret.strip()

    if not stripped:
        raise InvalidJWTConfigurationError("JWT_SECRET_KEY must be configured and non-empty.")

    if stripped.lower() in _KNOWN_WEAK_SECRETS:
        raise InvalidJWTConfigurationError(
            "JWT_SECRET_KEY must not use a known weak or placeholder value."
        )

    if len(secret.encode("utf-8")) < MIN_JWT_SECRET_BYTES:
        raise InvalidJWTConfigurationError(
            f"JWT_SECRET_KEY must be at least {MIN_JWT_SECRET_BYTES} bytes."
        )

    if len(set(stripped)) < MIN_JWT_SECRET_UNIQUE_CHARS:
        raise InvalidJWTConfigurationError("JWT_SECRET_KEY has insufficient character diversity.")

    if settings.jwt_algorithm != SUPPORTED_JWT_ALGORITHM:
        raise InvalidJWTConfigurationError(f"JWT_ALGORITHM must be '{SUPPORTED_JWT_ALGORITHM}'.")

    expire_minutes = settings.access_token_expire_minutes
    if expire_minutes < 1 or expire_minutes > MAX_ACCESS_TOKEN_EXPIRE_MINUTES:
        raise InvalidJWTConfigurationError(
            f"ACCESS_TOKEN_EXPIRE_MINUTES must be between 1 and {MAX_ACCESS_TOKEN_EXPIRE_MINUTES}."
        )

    return secret, settings.jwt_algorithm, expire_minutes


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
