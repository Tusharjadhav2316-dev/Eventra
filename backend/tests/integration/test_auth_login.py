import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.user import User


def _register_user(
    db_client: TestClient,
    *,
    name: str = "Tushar Jadhav",
    email: str = "tushar@example.com",
    password: str = "StrongPassword123!",
) -> dict[str, object]:
    response = db_client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert response.status_code == 201
    return response.json()


def test_login_valid_credentials_returns_bearer_jwt_for_user(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Registered user can log in and receive a signed HS256 JWT without password leaks."""
    registered = _register_user(db_client)
    response = db_client.post(
        "/api/auth/login",
        json={"email": "tushar@example.com", "password": "StrongPassword123!"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert isinstance(body["access_token"], str)
    assert "password" not in body
    assert "hashed_password" not in body

    user = db_session.scalar(select(User).where(User.email == "tushar@example.com"))
    assert user is not None

    settings = get_settings()
    claims = jwt.decode(
        body["access_token"],
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
    )
    assert claims["sub"] == str(registered["id"])
    assert claims["sub"] == str(user.id)
    assert "iat" in claims
    assert "exp" in claims
    assert "hashed_password" not in claims
    assert "password" not in claims


def test_login_normalizes_email_consistently_with_registration(
    db_client: TestClient,
) -> None:
    """Login trims and lowercases email just like registration."""
    _register_user(db_client, email="case.user@example.com")

    response = db_client.post(
        "/api/auth/login",
        json={"email": "  CASE.User@Example.COM  ", "password": "StrongPassword123!"},
    )

    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"


def test_login_incorrect_password_and_unknown_email_return_identical_401(
    db_client: TestClient,
) -> None:
    """Wrong password and unknown email must return the exact same 401 response."""
    _register_user(db_client, email="known@example.com")

    wrong_pw_resp = db_client.post(
        "/api/auth/login",
        json={"email": "known@example.com", "password": "WrongPassword123!"},
    )
    unknown_email_resp = db_client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "StrongPassword123!"},
    )

    assert wrong_pw_resp.status_code == 401
    assert unknown_email_resp.status_code == 401
    assert wrong_pw_resp.headers.get("www-authenticate") == "Bearer"
    assert unknown_email_resp.headers.get("www-authenticate") == "Bearer"
    assert wrong_pw_resp.json() == {"detail": "Invalid email or password."}
    assert unknown_email_resp.json() == wrong_pw_resp.json()
    assert "hashed_password" not in wrong_pw_resp.text
    assert "hashed_password" not in unknown_email_resp.text


@pytest.mark.parametrize(
    "payload",
    [
        {"password": "StrongPassword123!"},
        {"email": "not-an-email", "password": "StrongPassword123!"},
        {"email": "tushar@example.com"},
        {"email": "tushar@example.com", "password": ""},
    ],
)
def test_login_rejects_missing_or_invalid_fields(
    db_client: TestClient,
    payload: dict[str, str],
) -> None:
    """Missing email, invalid email, or missing/empty password must return 422."""
    response = db_client.post("/api/auth/login", json=payload)
    assert response.status_code == 422


def test_login_ignores_client_supplied_algorithm_and_omits_role_claim(
    db_client: TestClient,
) -> None:
    """Login must always sign with server HS256 and never embed role claims."""
    _register_user(db_client, email="alg@example.com")

    response = db_client.post(
        "/api/auth/login",
        json={
            "email": "alg@example.com",
            "password": "StrongPassword123!",
            "algorithm": "none",
            "role": "admin",
        },
    )

    assert response.status_code == 200
    token = response.json()["access_token"]
    header = jwt.get_unverified_header(token)
    assert header["alg"] == "HS256"

    settings = get_settings()
    claims = jwt.decode(token, settings.jwt_secret_key, algorithms=["HS256"])
    assert "role" not in claims
