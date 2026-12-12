"""Security primitives for password hashing and JWT access-token generation."""

from datetime import UTC, datetime, timedelta

import jwt
from fastapi.security import HTTPBearer
from pwdlib import PasswordHash

from app.core.config import Settings, get_settings, validate_jwt_settings
from app.core.exceptions import InvalidTokenError

# Reusable HTTP Bearer scheme for upcoming JWT-protected routes.
bearer_scheme = HTTPBearer(auto_error=False)

# Argon2-backed password hashing helper via pwdlib.
password_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2."""
    return password_hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against its stored Argon2 hash."""
    return password_hasher.verify(plain_password, hashed_password)


def create_access_token(
    subject: int | str,
    *,
    settings: Settings | None = None,
) -> str:
    """Create a signed HS256 JWT access token with UTC iat and exp claims."""
    active_settings = settings or get_settings()
    secret_key, algorithm, expire_minutes = validate_jwt_settings(active_settings)

    issued_at = datetime.now(UTC)
    expires_at = issued_at + timedelta(minutes=expire_minutes)
    payload = {
        "sub": str(subject),
        "iat": issued_at,
        "exp": expires_at,
    }
    return jwt.encode(payload, secret_key, algorithm=algorithm)


def decode_access_token_subject(
    token: str,
    *,
    settings: Settings | None = None,
) -> int:
    """Verify an HS256 JWT access token and return the canonical integer user ID."""
    active_settings = settings or get_settings()
    secret_key, algorithm, _ = validate_jwt_settings(active_settings)

    try:
        payload = jwt.decode(
            token,
            secret_key,
            algorithms=[algorithm],
            options={"require": ["sub", "exp"]},
        )
    except jwt.PyJWTError as exc:
        raise InvalidTokenError("Invalid or expired access token.") from exc

    sub = payload.get("sub")
    if not isinstance(sub, str) or not sub:
        raise InvalidTokenError("Invalid token subject.")

    try:
        user_id = int(sub)
    except ValueError as exc:
        raise InvalidTokenError("Invalid token subject.") from exc

    if user_id <= 0 or sub != str(user_id):
        raise InvalidTokenError("Invalid token subject.")

    return user_id
