from datetime import UTC, datetime, timedelta

import jwt
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.models.user import User


def _seed_user_and_token(
    db_client: TestClient,
    db_session: Session,
    *,
    name: str,
    email: str,
    role: str,
) -> tuple[User, str]:
    password = "StrongPassword123!"
    user = User(
        name=name,
        email=email,
        hashed_password=hash_password(password),
        role=role,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    login_resp = db_client.post("/api/auth/login", json={"email": email, "password": password})
    assert login_resp.status_code == 200
    return user, login_resp.json()["access_token"]


def test_authenticated_customer_receives_own_profile_without_password_hash(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated customer receives 200 OK with UserResponse and no credential leak."""
    customer, token = _seed_user_and_token(
        db_client,
        db_session,
        name="Me Customer",
        email="mecust@example.com",
        role="customer",
    )

    response = db_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == customer.id
    assert data["name"] == "Me Customer"
    assert data["email"] == "mecust@example.com"
    assert data["role"] == "customer"
    assert datetime.fromisoformat(data["created_at"]).tzinfo is not None
    assert "hashed_password" not in data
    assert "password" not in data
    assert "$argon2" not in response.text


def test_authenticated_admin_receives_admin_profile(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated admin receives 200 OK with role='admin' from database."""
    admin, token = _seed_user_and_token(
        db_client,
        db_session,
        name="Me Admin",
        email="meadmin@example.com",
        role="admin",
    )

    response = db_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == admin.id
    assert data["name"] == "Me Admin"
    assert data["email"] == "meadmin@example.com"
    assert data["role"] == "admin"


def test_auth_me_rejects_missing_malformed_and_expired_tokens_with_401(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Missing header, malformed token, and expired JWT return 401 with Bearer challenge."""
    customer, _ = _seed_user_and_token(
        db_client,
        db_session,
        name="Token Guard",
        email="metoken@example.com",
        role="customer",
    )
    settings = get_settings()
    expired_token = jwt.encode(
        {
            "sub": str(customer.id),
            "iat": datetime.now(UTC) - timedelta(hours=2),
            "exp": datetime.now(UTC) - timedelta(minutes=5),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )

    missing = db_client.get("/api/auth/me")
    malformed = db_client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer malformed.token.value"},
    )
    expired = db_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    for resp in (missing, malformed, expired):
        assert resp.status_code == 401
        assert resp.headers.get("www-authenticate") == "Bearer"


def test_auth_me_rejects_deleted_user_with_valid_jwt(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Valid token belonging to a deleted database user returns 401."""
    token = create_access_token(subject=999_999)

    response = db_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_auth_me_ignores_client_supplied_user_id_query_parameter(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Query parameters such as ?user_id=<other> cannot replace the authenticated user profile."""
    customer, token = _seed_user_and_token(
        db_client,
        db_session,
        name="Primary User",
        email="meprimary@example.com",
        role="customer",
    )
    other_user, _ = _seed_user_and_token(
        db_client,
        db_session,
        name="Other Admin",
        email="meotheradmin@example.com",
        role="admin",
    )

    response = db_client.get(
        f"/api/auth/me?user_id={other_user.id}",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == customer.id
    assert data["email"] == "meprimary@example.com"
    assert data["role"] == "customer"
