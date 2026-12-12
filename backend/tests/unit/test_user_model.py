from datetime import UTC

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.user import User


def test_create_user_persists_with_default_customer_role_and_utc_timestamp(
    db_session: Session,
) -> None:
    """A valid User should persist with customer default role and UTC created_at."""
    user = User(
        name="Aarav Sharma",
        email="aarav@example.com",
        hashed_password="$argon2id$v=19$m=65536,t=3,p=4$dummyhashvalue",
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    assert user.id is not None
    assert user.name == "Aarav Sharma"
    assert user.email == "aarav@example.com"
    assert user.role == "customer"
    assert user.created_at is not None
    assert user.created_at.tzinfo is not None
    assert user.created_at.utcoffset() == UTC.utcoffset(user.created_at)


def test_user_allows_admin_role(db_session: Session) -> None:
    """A User can explicitly be created with the admin role."""
    admin = User(
        name="Admin User",
        email="admin@example.com",
        hashed_password="$argon2id$v=19$m=65536,t=3,p=4$dummyhashvalue",
        role="admin",
    )
    db_session.add(admin)
    db_session.commit()
    db_session.refresh(admin)

    assert admin.role == "admin"


def test_user_unique_email_constraint_rejects_duplicates(db_session: Session) -> None:
    """Database UNIQUE constraint must reject duplicate user emails."""
    first = User(
        name="First User",
        email="duplicate@example.com",
        hashed_password="$argon2id$hash1",
    )
    second = User(
        name="Second User",
        email="duplicate@example.com",
        hashed_password="$argon2id$hash2",
    )
    db_session.add(first)
    db_session.commit()

    db_session.add(second)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


@pytest.mark.parametrize(
    "missing_field",
    ["name", "email", "hashed_password"],
)
def test_user_required_fields_reject_null(
    db_session: Session,
    missing_field: str,
) -> None:
    """Required User fields must reject NULL values at the database level."""
    payload: dict[str, str | None] = {
        "name": "Test User",
        "email": "required@example.com",
        "hashed_password": "$argon2id$hash",
    }
    payload[missing_field] = None

    user = User(**payload)  # type: ignore[arg-type]
    db_session.add(user)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_user_role_check_constraint_rejects_invalid_role(db_session: Session) -> None:
    """Database CHECK constraint must reject roles other than customer or admin."""
    user = User(
        name="Invalid Role User",
        email="badrole@example.com",
        hashed_password="$argon2id$hash",
        role="superuser",
    )
    db_session.add(user)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
