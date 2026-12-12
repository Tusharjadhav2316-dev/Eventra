from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import DuplicateEmailError, InvalidCredentialsError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories import user_repository
from app.schemas.auth import LoginRequest, RegisterRequest

POSTGRES_UNIQUE_VIOLATION = "23505"
USER_EMAIL_CONSTRAINTS = frozenset({"ix_users_email", "uq_users_email"})


def _is_duplicate_email_error(exc: IntegrityError) -> bool:
    """Return True only when PostgreSQL reports a unique violation on users.email."""
    orig = exc.orig
    if orig is None:
        return False
    pgcode = getattr(orig, "pgcode", None)
    diag = getattr(orig, "diag", None)
    constraint_name = getattr(diag, "constraint_name", None)
    return pgcode == POSTGRES_UNIQUE_VIOLATION and constraint_name in USER_EMAIL_CONSTRAINTS


def register_user(db: Session, payload: RegisterRequest) -> User:
    """Register a new customer account with Argon2 password hashing."""
    if user_repository.get_by_email(db, payload.email) is not None:
        raise DuplicateEmailError("Email is already registered.")

    user = user_repository.create(
        db,
        name=payload.name,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role="customer",
    )

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _is_duplicate_email_error(exc):
            raise DuplicateEmailError("Email is already registered.") from exc
        raise

    db.refresh(user)
    return user


def authenticate_user(db: Session, payload: LoginRequest) -> str:
    """Verify user credentials via Argon2 and issue a signed JWT access token."""
    user = user_repository.get_by_email(db, payload.email)
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise InvalidCredentialsError("Invalid email or password.")

    return create_access_token(subject=user.id)
