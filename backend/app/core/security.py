"""Security primitives for password hashing and future authentication."""

from fastapi.security import HTTPBearer
from pwdlib import PasswordHash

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
