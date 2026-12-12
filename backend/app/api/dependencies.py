from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.core.exceptions import InvalidTokenError
from app.core.security import bearer_scheme, decode_access_token_subject
from app.database.session import get_db
from app.models.user import User
from app.repositories import user_repository


def _unauthorized_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate the caller via Bearer JWT and load their current User row."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        raise _unauthorized_error()

    try:
        user_id = decode_access_token_subject(credentials.credentials)
    except InvalidTokenError as exc:
        raise _unauthorized_error() from exc

    user = user_repository.get_by_id(db, user_id)
    if user is None:
        raise _unauthorized_error()

    return user


def require_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """Authorize only authenticated users whose current database role is 'admin'."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required.",
        )
    return current_user
