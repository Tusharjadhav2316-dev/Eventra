"""Security primitives prepared for future authentication implementation."""

from fastapi.security import HTTPBearer
from pwdlib import PasswordHash

# Reusable HTTP Bearer scheme for upcoming JWT-protected routes.
bearer_scheme = HTTPBearer(auto_error=False)

# Argon2-backed password hashing helper via pwdlib.
password_hasher = PasswordHash.recommended()
