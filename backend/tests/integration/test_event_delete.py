from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User


def _create_user_and_token(
    db_client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: str,
) -> tuple[User, str]:
    password = "StrongPassword123!"
    user = User(
        name=f"{role.title()} User",
        email=email,
        hashed_password=hash_password(password),
        role=role,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    resp = db_client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return user, resp.json()["access_token"]


def _seed_event(db_session: Session, *, event_code: str = "EVT-DEL-01") -> Event:
    event = Event(
        event_code=event_code,
        name="Deletable Summit",
        venue="Hall C",
        category="Music",
        event_datetime=datetime.now(UTC) + timedelta(days=12),
        ticket_price=Decimal("250.00"),
        available_seats=30,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def test_admin_can_delete_event_without_booking_history(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Admin can delete an event that has zero bookings (204 No Content)."""
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="deladmin@example.com", role="admin"
    )
    event = _seed_event(db_session, event_code="EVT-DEL-EMPTY")
    event_id = event.id

    response = db_client.delete(
        f"/api/events/{event_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 204
    assert response.content == b""
    assert db_session.scalar(select(Event).where(Event.id == event_id)) is None


def test_customer_cannot_delete_event_returns_403(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated customer receives 403 Forbidden and event remains persisted."""
    _, customer_token = _create_user_and_token(
        db_client, db_session, email="delcust@example.com", role="customer"
    )
    event = _seed_event(db_session, event_code="EVT-DEL-CUST")

    response = db_client.delete(
        f"/api/events/{event.id}",
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 403
    assert db_session.get(Event, event.id) is not None


def test_unauthenticated_delete_event_returns_401(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Missing token on DELETE returns 401 Unauthorized."""
    event = _seed_event(db_session, event_code="EVT-DEL-UNAUTH")

    response = db_client.delete(f"/api/events/{event.id}")

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_delete_nonexistent_event_returns_404(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Deleting a nonexistent event returns 404 Not Found."""
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="del404@example.com", role="admin"
    )

    response = db_client.delete(
        "/api/events/999999",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.parametrize("booking_status", ["CONFIRMED", "CANCELLED"])
def test_cannot_delete_event_with_booking_history_preserves_bookings(
    db_client: TestClient,
    db_session: Session,
    booking_status: str,
) -> None:
    """Events with active or cancelled bookings return 409 and preserve all records."""
    customer, _ = _create_user_and_token(
        db_client,
        db_session,
        email=f"hist_{booking_status.lower()}@example.com",
        role="customer",
    )
    _, admin_token = _create_user_and_token(
        db_client,
        db_session,
        email=f"admindel_{booking_status.lower()}@example.com",
        role="admin",
    )
    event = _seed_event(db_session, event_code=f"EVT-HIST-{booking_status}")
    booking = Booking(
        user_id=customer.id,
        event_id=event.id,
        tickets=2,
        unit_price=Decimal("250.00"),
        total_price=Decimal("500.00"),
        status=booking_status,
    )
    db_session.add(booking)
    db_session.commit()
    db_session.refresh(booking)

    response = db_client.delete(
        f"/api/events/{event.id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 409
    assert db_session.get(Event, event.id) is not None
    persisted_booking = db_session.get(Booking, booking.id)
    assert persisted_booking is not None
    assert persisted_booking.status == booking_status


def test_delete_event_fk_restrict_race_raises_event_has_bookings_error(
    db_client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """If a booking is inserted after has_bookings check, ON DELETE RESTRICT maps to 409."""
    from app.core.exceptions import EventHasBookingsError
    from app.repositories import event_repository
    from app.services import event_service

    customer, _ = _create_user_and_token(
        db_client, db_session, email="fkrace@example.com", role="customer"
    )
    event = _seed_event(db_session, event_code="EVT-FKRACE-01")
    booking = Booking(
        user_id=customer.id,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("250.00"),
        total_price=Decimal("250.00"),
    )
    db_session.add(booking)
    db_session.commit()

    monkeypatch.setattr(event_repository, "has_bookings", lambda _db, _id: False)

    with pytest.raises(EventHasBookingsError):
        event_service.delete_event(db_session, event.id)

    assert db_session.get(Event, event.id) is not None
    assert db_session.get(Booking, booking.id) is not None
