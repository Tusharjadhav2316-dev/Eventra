from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import User


def get_by_email(db: Session, email: str) -> User | None:
    """Fetch a user by normalized email address."""
    return db.scalar(select(User).where(User.email == email))


def get_by_id(db: Session, user_id: int) -> User | None:
    """Fetch a user by primary key ID."""
    return db.get(User, user_id)


def create(
    db: Session,
    *,
    name: str,
    email: str,
    hashed_password: str,
    role: str = "customer",
) -> User:
    """Stage a new User row in the current database session."""
    user = User(
        name=name,
        email=email,
        hashed_password=hashed_password,
        role=role,
    )
    db.add(user)
    return user
