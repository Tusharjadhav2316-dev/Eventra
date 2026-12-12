from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.dependencies import require_admin
from app.core.config import get_settings
from app.core.security import hash_password
from app.database.session import get_db
from app.main import create_app
from app.models.user import User


@pytest.fixture()
def admin_client(db_session: Session) -> Generator[TestClient, None, None]:
    """Mount a test-only admin-protected route on a fresh FastAPI app."""
    application = create_app()
    test_router = APIRouter()

    @test_router.get("/_test/admin")
    def _admin_only(admin_user: User = Depends(require_admin)) -> dict[str, object]:
        return {
            "id": admin_user.id,
            "email": admin_user.email,
            "role": admin_user.role,
        }

    application.include_router(test_router)

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    application.dependency_overrides[get_db] = _override_get_db

    with TestClient(application) as test_client:
        yield test_client


def _create_user_and_login(
    client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: str = "customer",
    password: str = "StrongPassword123!",
) -> tuple[User, str]:
    user = User(
        name=f"{role.title()} User",
        email=email,
        hashed_password=hash_password(password),
        role=role,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    login_resp = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200
    return user, login_resp.json()["access_token"]


def test_admin_can_access_admin_protected_route(
    admin_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated user with database role='admin' is authorized (200 OK)."""
    admin, token = _create_user_and_login(
        admin_client,
        db_session,
        email="admin@example.com",
        role="admin",
    )

    response = admin_client.get(
        "/_test/admin",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "id": admin.id,
        "email": "admin@example.com",
        "role": "admin",
    }


def test_customer_receives_403_on_admin_route(
    admin_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated customer must be rejected with 403 Forbidden."""
    _, token = _create_user_and_login(
        admin_client,
        db_session,
        email="customer@example.com",
        role="customer",
    )

    response = admin_client.get(
        "/_test/admin",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 403
    assert response.json() == {"detail": "Admin privileges required."}


def test_unauthenticated_and_malformed_token_return_401_on_admin_route(
    admin_client: TestClient,
) -> None:
    """Missing or malformed credentials must return 401 (authentication), not 403."""
    missing_resp = admin_client.get("/_test/admin")
    malformed_resp = admin_client.get(
        "/_test/admin",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )

    assert missing_resp.status_code == 401
    assert missing_resp.headers.get("www-authenticate") == "Bearer"
    assert malformed_resp.status_code == 401
    assert malformed_resp.headers.get("www-authenticate") == "Bearer"


def test_forged_role_admin_claim_in_jwt_cannot_elevate_customer(
    admin_client: TestClient,
    db_session: Session,
) -> None:
    """JWT containing a forged role='admin' claim must not grant admin access to a customer."""
    customer, _ = _create_user_and_login(
        admin_client,
        db_session,
        email="forgedrole@example.com",
        role="customer",
    )
    settings = get_settings()
    now = datetime.now(UTC)
    forged_token = jwt.encode(
        {
            "sub": str(customer.id),
            "role": "admin",
            "iat": now,
            "exp": now + timedelta(minutes=15),
        },
        settings.jwt_secret_key,
        algorithm="HS256",
    )

    response = admin_client.get(
        "/_test/admin",
        headers={"Authorization": f"Bearer {forged_token}"},
    )

    assert response.status_code == 403
    assert response.json() == {"detail": "Admin privileges required."}


def test_demoted_admin_is_immediately_denied_with_403(
    admin_client: TestClient,
    db_session: Session,
) -> None:
    """An admin demoted to customer in PostgreSQL loses access even with an active JWT."""
    admin, token = _create_user_and_login(
        admin_client,
        db_session,
        email="demoted@example.com",
        role="admin",
    )

    first = admin_client.get("/_test/admin", headers={"Authorization": f"Bearer {token}"})
    assert first.status_code == 200

    admin.role = "customer"
    db_session.commit()

    second = admin_client.get("/_test/admin", headers={"Authorization": f"Bearer {token}"})
    assert second.status_code == 403


def test_promoted_customer_is_immediately_authorized_with_200(
    admin_client: TestClient,
    db_session: Session,
) -> None:
    """A customer promoted to admin in PostgreSQL gains access on the next request."""
    customer, token = _create_user_and_login(
        admin_client,
        db_session,
        email="promoted@example.com",
        role="customer",
    )

    first = admin_client.get("/_test/admin", headers={"Authorization": f"Bearer {token}"})
    assert first.status_code == 403

    customer.role = "admin"
    db_session.commit()

    second = admin_client.get("/_test/admin", headers={"Authorization": f"Bearer {token}"})
    assert second.status_code == 200
    assert second.json()["role"] == "admin"


def test_deleted_admin_user_returns_401_on_admin_route(
    admin_client: TestClient,
    db_session: Session,
) -> None:
    """Deleted admin user must fail authentication with 401."""
    admin, token = _create_user_and_login(
        admin_client,
        db_session,
        email="deletedadmin@example.com",
        role="admin",
    )
    db_session.delete(admin)
    db_session.commit()

    response = admin_client.get(
        "/_test/admin",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
