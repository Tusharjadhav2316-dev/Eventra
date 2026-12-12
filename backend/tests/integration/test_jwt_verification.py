from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.database.session import get_db
from app.main import create_app
from app.models.user import User


@pytest.fixture()
def protected_client(db_session: Session) -> Generator[TestClient, None, None]:
    """Mount a test-only protected route on a fresh FastAPI app for dependency testing."""
    application = create_app()
    test_router = APIRouter()

    @test_router.get("/_test/me")
    def _me(current_user: User = Depends(get_current_user)) -> dict[str, object]:
        return {
            "id": current_user.id,
            "name": current_user.name,
            "email": current_user.email,
            "role": current_user.role,
        }

    application.include_router(test_router)

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    application.dependency_overrides[get_db] = _override_get_db

    with TestClient(application) as test_client:
        yield test_client


def _register_and_login(
    client: TestClient,
    *,
    email: str = "jwtuser@example.com",
    password: str = "StrongPassword123!",
) -> tuple[dict[str, object], str]:
    reg_resp = client.post(
        "/api/auth/register",
        json={"name": "JWT User", "email": email, "password": password},
    )
    assert reg_resp.status_code == 201

    login_resp = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200
    return reg_resp.json(), login_resp.json()["access_token"]


def test_valid_jwt_authenticates_existing_user_without_leaking_password(
    protected_client: TestClient,
) -> None:
    """Valid Bearer JWT loads the database User and omits password/hash from response."""
    user_data, token = _register_and_login(protected_client)

    response = protected_client.get(
        "/_test/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == user_data["id"]
    assert body["email"] == "jwtuser@example.com"
    assert body["role"] == "customer"
    assert "password" not in body
    assert "hashed_password" not in body


def test_missing_authorization_header_returns_401(
    protected_client: TestClient,
) -> None:
    """Requests without Authorization header must fail with 401 and WWW-Authenticate."""
    response = protected_client.get("/_test/me")

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json() == {"detail": "Could not validate credentials."}


@pytest.mark.parametrize(
    "auth_header",
    [
        "Bearer",
        "Bearer   ",
        "Basic dXNlcjpwYXNz",
        "Token some-token",
    ],
)
def test_missing_or_non_bearer_token_returns_401(
    protected_client: TestClient,
    auth_header: str,
) -> None:
    """Non-Bearer schemes or empty Bearer tokens must return 401."""
    response = protected_client.get("/_test/me", headers={"Authorization": auth_header})

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json() == {"detail": "Could not validate credentials."}


def test_malformed_jwt_returns_401_without_leaking_details(
    protected_client: TestClient,
) -> None:
    """Malformed JWT returns 401 with generic error and no PyJWT exception text."""
    response = protected_client.get(
        "/_test/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json() == {"detail": "Could not validate credentials."}
    assert "Not enough segments" not in response.text


def test_invalid_signature_jwt_returns_401(
    protected_client: TestClient,
) -> None:
    """Token signed with the wrong secret must be rejected with 401."""
    user_data, _ = _register_and_login(protected_client, email="wrongsig@example.com")
    now = datetime.now(UTC)
    forged_token = jwt.encode(
        {"sub": str(user_data["id"]), "iat": now, "exp": now + timedelta(minutes=15)},
        "completely-different-secret-key-at-least-32-bytes!",
        algorithm="HS256",
    )

    response = protected_client.get(
        "/_test/me",
        headers={"Authorization": f"Bearer {forged_token}"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json() == {"detail": "Could not validate credentials."}


def test_expired_jwt_returns_401(protected_client: TestClient) -> None:
    """Expired JWT must return 401 without leaking signature/expiry internals."""
    user_data, _ = _register_and_login(protected_client, email="expired@example.com")
    settings = get_settings()
    expired_at = datetime.now(UTC) - timedelta(minutes=5)
    expired_token = jwt.encode(
        {
            "sub": str(user_data["id"]),
            "iat": expired_at - timedelta(minutes=30),
            "exp": expired_at,
        },
        settings.jwt_secret_key,
        algorithm="HS256",
    )

    response = protected_client.get(
        "/_test/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json() == {"detail": "Could not validate credentials."}
    assert "Signature has expired" not in response.text


def test_unexpected_algorithm_jwt_returns_401(
    protected_client: TestClient,
) -> None:
    """JWT using HS384 or alg=none must be rejected even with matching key."""
    user_data, _ = _register_and_login(protected_client, email="algnone@example.com")
    settings = get_settings()
    now = datetime.now(UTC)

    for alg, key in [("HS384", settings.jwt_secret_key), ("none", "")]:
        token = jwt.encode(
            {"sub": str(user_data["id"]), "iat": now, "exp": now + timedelta(minutes=15)},
            key,
            algorithm=alg,
        )
        response = protected_client.get(
            "/_test/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 401
        assert response.json() == {"detail": "Could not validate credentials."}


def test_missing_sub_claim_returns_401(protected_client: TestClient) -> None:
    """JWT missing the sub claim must return 401."""
    settings = get_settings()
    now = datetime.now(UTC)
    token = jwt.encode(
        {"iat": now, "exp": now + timedelta(minutes=15)},
        settings.jwt_secret_key,
        algorithm="HS256",
    )

    response = protected_client.get(
        "/_test/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.json() == {"detail": "Could not validate credentials."}


@pytest.mark.parametrize("bad_sub", ["", "   ", "not-a-number", "-1", "0"])
def test_empty_or_invalid_sub_claim_returns_401(
    protected_client: TestClient,
    bad_sub: str,
) -> None:
    """JWT with empty or non-positive-integer sub claim must return 401."""
    settings = get_settings()
    now = datetime.now(UTC)
    token = jwt.encode(
        {"sub": bad_sub, "iat": now, "exp": now + timedelta(minutes=15)},
        settings.jwt_secret_key,
        algorithm="HS256",
    )

    response = protected_client.get(
        "/_test/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.json() == {"detail": "Could not validate credentials."}


def test_deleted_or_nonexistent_user_token_returns_401(
    protected_client: TestClient,
    db_session: Session,
) -> None:
    """Validly signed token for a deleted or nonexistent user must return 401."""
    user_data, token = _register_and_login(protected_client, email="deleted@example.com")
    user = db_session.get(User, user_data["id"])
    assert user is not None
    db_session.delete(user)
    db_session.commit()

    response = protected_client.get(
        "/_test/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json() == {"detail": "Could not validate credentials."}
