from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.event import Event
from app.models.user import User


def _create_token_for_role(
    db_client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: str,
) -> str:
    password = "StrongPassword123!"
    user = User(
        name=f"{role.title()} User",
        email=email,
        hashed_password=hash_password(password),
        role=role,
    )
    db_session.add(user)
    db_session.commit()

    resp = db_client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


def _valid_event_payload(**overrides: object) -> dict[str, object]:
    future_dt = (datetime.now(UTC) + timedelta(days=30)).isoformat()
    payload: dict[str, object] = {
        "event_code": "EVT-2027-CONF-01",
        "name": "Eventra Craft Summit",
        "venue": "Bengaluru Convention Center",
        "category": "Technology",
        "event_datetime": future_dt,
        "ticket_price": "1499.50",
        "available_seats": 150,
    }
    payload.update(overrides)
    return payload


def test_admin_can_create_event(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Admin can create an event and persist exact Decimal price and UTC datetime."""
    admin_token = _create_token_for_role(
        db_client, db_session, email="evtadmin@example.com", role="admin"
    )
    payload = _valid_event_payload()

    response = db_client.post(
        "/api/events",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 201
    data = response.json()
    assert set(data.keys()) == {
        "id",
        "event_code",
        "name",
        "venue",
        "category",
        "event_datetime",
        "ticket_price",
        "available_seats",
        "created_at",
        "updated_at",
    }
    assert data["event_code"] == "EVT-2027-CONF-01"
    assert data["ticket_price"] == "1499.50"
    assert data["available_seats"] == 150

    persisted = db_session.scalar(select(Event).where(Event.event_code == "EVT-2027-CONF-01"))
    assert persisted is not None
    assert persisted.ticket_price == Decimal("1499.50")
    assert persisted.event_datetime.utcoffset() == timedelta(0)


def test_create_event_normalizes_timezone_to_utc(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Timezone-aware non-UTC event_datetime is converted and stored in UTC."""
    admin_token = _create_token_for_role(
        db_client, db_session, email="tzadmin@example.com", role="admin"
    )
    future_ist = (datetime.now(UTC) + timedelta(days=10)).strftime("%Y-%m-%dT%H:%M:%S+05:30")
    payload = _valid_event_payload(
        event_code="EVT-TZ-001",
        event_datetime=future_ist,
    )

    response = db_client.post(
        "/api/events",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 201
    persisted = db_session.scalar(select(Event).where(Event.event_code == "EVT-TZ-001"))
    assert persisted is not None
    assert persisted.event_datetime.utcoffset() == timedelta(0)


def test_customer_cannot_create_event_returns_403(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated customer must receive 403 Forbidden."""
    customer_token = _create_token_for_role(
        db_client, db_session, email="evtcust@example.com", role="customer"
    )

    response = db_client.post(
        "/api/events",
        json=_valid_event_payload(event_code="EVT-CUST-DENY"),
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 403


def test_unauthenticated_and_invalid_token_create_event_returns_401(
    db_client: TestClient,
) -> None:
    """Missing or invalid Bearer token must return 401 Unauthorized."""
    missing = db_client.post("/api/events", json=_valid_event_payload())
    invalid = db_client.post(
        "/api/events",
        json=_valid_event_payload(),
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )

    assert missing.status_code == 401
    assert missing.headers.get("www-authenticate") == "Bearer"
    assert invalid.status_code == 401
    assert invalid.headers.get("www-authenticate") == "Bearer"


def test_duplicate_event_code_returns_409(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Creating an event with an existing event_code must return 409 Conflict."""
    admin_token = _create_token_for_role(
        db_client, db_session, email="dupadmin@example.com", role="admin"
    )
    first = db_client.post(
        "/api/events",
        json=_valid_event_payload(event_code="EVT-DUP-99"),
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert first.status_code == 201

    duplicate = db_client.post(
        "/api/events",
        json=_valid_event_payload(event_code="EVT-DUP-99", name="Different Name"),
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert duplicate.status_code == 409
    assert "detail" in duplicate.json()


@pytest.mark.parametrize(
    "invalid_overrides",
    [
        {"ticket_price": "-0.01"},
        {"available_seats": -1},
        {"available_seats": 12.5},
        {"available_seats": True},
        {"event_datetime": (datetime.now(UTC) - timedelta(hours=1)).isoformat()},
        {"event_datetime": "2027-05-01T10:00:00"},
        {"event_code": "   "},
        {"name": "   "},
    ],
)
def test_create_event_rejects_invalid_inputs_with_422(
    db_client: TestClient,
    db_session: Session,
    invalid_overrides: dict[str, object],
) -> None:
    """Negative price/seats, past/naive datetime, or blank strings return 422."""
    admin_token = _create_token_for_role(
        db_client, db_session, email="valadmin@example.com", role="admin"
    )

    response = db_client.post(
        "/api/events",
        json=_valid_event_payload(**invalid_overrides),
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


def test_create_event_propagates_unrelated_integrity_error(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Non-event_code IntegrityError must roll back and propagate, not return 409."""
    from app.repositories import event_repository
    from app.schemas.events import EventCreate
    from app.services import event_service

    original_create = event_repository.create

    def _create_with_null_name(db: Session, **kwargs: object) -> Event:
        kwargs["name"] = None
        return original_create(db, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(event_repository, "create", _create_with_null_name)

    payload = EventCreate(**_valid_event_payload(event_code="EVT-ERR-01"))  # type: ignore[arg-type]
    with pytest.raises(IntegrityError):
        event_service.create_event(db_session, payload)

    assert db_session.scalar(select(Event).where(Event.event_code == "EVT-ERR-01")) is None
