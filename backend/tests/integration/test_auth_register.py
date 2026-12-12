import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import DuplicateEmailError
from app.core.security import verify_password
from app.models.user import User
from app.repositories import user_repository
from app.schemas.auth import RegisterRequest
from app.services import auth_service


def test_register_valid_user_creates_customer_and_hashes_password(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Valid registration persists a customer with Argon2 hash and hides hashed_password."""
    raw_password = "StrongPassword123!"
    response = db_client.post(
        "/api/auth/register",
        json={
            "name": "Aarav Sharma",
            "email": "aarav@example.com",
            "password": raw_password,
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["id"] is not None
    assert data["name"] == "Aarav Sharma"
    assert data["email"] == "aarav@example.com"
    assert data["role"] == "customer"
    assert "created_at" in data
    assert "hashed_password" not in data
    assert "password" not in data

    persisted_user = db_session.scalar(select(User).where(User.email == "aarav@example.com"))
    assert persisted_user is not None
    assert persisted_user.role == "customer"
    assert persisted_user.hashed_password != raw_password
    assert persisted_user.hashed_password.startswith("$argon2")
    assert verify_password(raw_password, persisted_user.hashed_password) is True


def test_register_normalizes_email_before_persisting(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Email addresses must be trimmed and lowercased consistently."""
    response = db_client.post(
        "/api/auth/register",
        json={
            "name": "Priya Nair",
            "email": "  Priya.Nair@Example.COM ",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 201
    assert response.json()["email"] == "priya.nair@example.com"

    persisted_user = db_session.scalar(select(User).where(User.email == "priya.nair@example.com"))
    assert persisted_user is not None


def test_register_rejects_duplicate_email_case_insensitively(
    db_client: TestClient,
) -> None:
    """Duplicate email (including mixed-case variants) must return 409 Conflict."""
    first = db_client.post(
        "/api/auth/register",
        json={
            "name": "First User",
            "email": "repeat@example.com",
            "password": "StrongPassword123!",
        },
    )
    assert first.status_code == 201

    duplicate = db_client.post(
        "/api/auth/register",
        json={
            "name": "Second User",
            "email": "REPEAT@Example.com",
            "password": "AnotherPassword123!",
        },
    )
    assert duplicate.status_code == 409
    assert "detail" in duplicate.json()


def test_register_cannot_escalate_role_to_admin(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Supplying role='admin' in registration payload must still create a customer."""
    response = db_client.post(
        "/api/auth/register",
        json={
            "name": "Sneaky User",
            "email": "sneaky@example.com",
            "password": "StrongPassword123!",
            "role": "admin",
        },
    )

    assert response.status_code == 201
    assert response.json()["role"] == "customer"

    persisted_user = db_session.scalar(select(User).where(User.email == "sneaky@example.com"))
    assert persisted_user is not None
    assert persisted_user.role == "customer"


@pytest.mark.parametrize(
    "invalid_email",
    ["not-an-email", "missing-domain@", "@missing-local.com", "spaces in@email.com"],
)
def test_register_rejects_invalid_email(
    db_client: TestClient,
    invalid_email: str,
) -> None:
    """Invalid email addresses must fail Pydantic validation with 422."""
    response = db_client.post(
        "/api/auth/register",
        json={
            "name": "Invalid Email",
            "email": invalid_email,
            "password": "StrongPassword123!",
        },
    )
    assert response.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"email": "noname@example.com", "password": "StrongPassword123!"},
        {"name": "No Email", "password": "StrongPassword123!"},
        {"name": "No Password", "email": "nopw@example.com"},
        {"name": "   ", "email": "blankname@example.com", "password": "StrongPassword123!"},
        {"name": "Short Pw", "email": "short@example.com", "password": "123"},
        {"name": "Blank Pw", "email": "blankpw@example.com", "password": "        "},
    ],
)
def test_register_rejects_missing_or_invalid_required_fields(
    db_client: TestClient,
    payload: dict[str, str],
) -> None:
    """Missing required fields, blank names, or short passwords must return 422."""
    response = db_client.post("/api/auth/register", json=payload)
    assert response.status_code == 422


def test_register_user_maps_unique_email_integrity_error_race_to_duplicate_email_error(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Concurrent violation on ix_users_email rolls back and raises DuplicateEmailError."""
    existing = User(
        name="Existing User",
        email="race@example.com",
        hashed_password="$argon2id$hash",
    )
    db_session.add(existing)
    db_session.commit()

    # Simulate a race where get_by_email returned None before another transaction committed.
    monkeypatch.setattr(user_repository, "get_by_email", lambda _db, _email: None)

    payload = RegisterRequest(
        name="Racing User",
        email="race@example.com",
        password="StrongPassword123!",
    )
    with pytest.raises(DuplicateEmailError):
        auth_service.register_user(db_session, payload)

    # Session must remain healthy (not left in PendingRollbackError state).
    persisted = db_session.scalar(select(User).where(User.email == "race@example.com"))
    assert persisted is not None
    assert persisted.name == "Existing User"


def test_register_user_propagates_unrelated_integrity_error_and_rolls_back(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Non-email IntegrityError rolls back and propagates without raising DuplicateEmailError."""
    original_create = user_repository.create

    def _create_with_invalid_role(
        db: Session,
        *,
        name: str,
        email: str,
        hashed_password: str,
        role: str = "customer",
    ) -> User:
        return original_create(
            db,
            name=name,
            email=email,
            hashed_password=hashed_password,
            role="invalid_role",
        )

    monkeypatch.setattr(user_repository, "create", _create_with_invalid_role)

    payload = RegisterRequest(
        name="Broken Constraint",
        email="constraint@example.com",
        password="StrongPassword123!",
    )
    with pytest.raises(IntegrityError):
        auth_service.register_user(db_session, payload)

    # Session must remain clean and queryable after rollback.
    assert db_session.scalar(select(User).where(User.email == "constraint@example.com")) is None
