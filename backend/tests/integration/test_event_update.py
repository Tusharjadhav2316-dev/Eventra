from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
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


def _seed_event(
    db_session: Session,
    *,
    event_code: str = "EVT-UPD-01",
    available_seats: int = 100,
    ticket_price: Decimal = Decimal("500.00"),
) -> Event:
    event = Event(
        event_code=event_code,
        name="Original Summit",
        venue="Hall A",
        category="Technology",
        event_datetime=datetime.now(UTC) + timedelta(days=20),
        ticket_price=ticket_price,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def _update_payload(event: Event, **overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "event_code": event.event_code,
        "name": "Updated Summit",
        "venue": "Hall B",
        "category": "Engineering",
        "event_datetime": (datetime.now(UTC) + timedelta(days=25)).isoformat(),
        "ticket_price": "750.00",
        "available_seats": event.available_seats,
    }
    payload.update(overrides)
    return payload


def test_admin_can_update_existing_event_keeping_own_code(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Admin can update event details while keeping the event's own event_code."""
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="updadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=100)
    payload = _update_payload(event, available_seats=80)

    response = db_client.put(
        f"/api/events/{event.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == event.id
    assert data["event_code"] == event.event_code
    assert data["name"] == "Updated Summit"
    assert data["venue"] == "Hall B"
    assert data["category"] == "Engineering"
    assert data["ticket_price"] == "750.00"
    assert data["available_seats"] == 80


def test_updating_event_price_does_not_alter_existing_booking_snapshot(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Updating event ticket_price leaves existing bookings' snapshot prices intact."""
    customer, _ = _create_user_and_token(
        db_client, db_session, email="snapcust@example.com", role="customer"
    )
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="snapadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=50, ticket_price=Decimal("400.00"))
    booking = Booking(
        user_id=customer.id,
        event_id=event.id,
        tickets=2,
        unit_price=Decimal("400.00"),
        total_price=Decimal("800.00"),
    )
    db_session.add(booking)
    db_session.commit()

    response = db_client.put(
        f"/api/events/{event.id}",
        json=_update_payload(event, ticket_price="999.00", available_seats=50),
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 200

    db_session.refresh(booking)
    assert booking.unit_price == Decimal("400.00")
    assert booking.total_price == Decimal("800.00")


def test_customer_cannot_update_event_returns_403(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated customer receives 403 Forbidden on event update."""
    _, customer_token = _create_user_and_token(
        db_client, db_session, email="updcust@example.com", role="customer"
    )
    event = _seed_event(db_session)

    response = db_client.put(
        f"/api/events/{event.id}",
        json=_update_payload(event),
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 403


def test_unauthenticated_update_event_returns_401(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Missing Bearer token on update returns 401 Unauthorized."""
    event = _seed_event(db_session)

    response = db_client.put(f"/api/events/{event.id}", json=_update_payload(event))

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_update_nonexistent_event_returns_404(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Updating a nonexistent event ID returns 404 Not Found."""
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="notfoundadmin@example.com", role="admin"
    )
    dummy = Event(
        id=999999,
        event_code="EVT-NONE",
        name="None",
        venue="None",
        category="Tech",
        event_datetime=datetime.now(UTC) + timedelta(days=5),
        ticket_price=Decimal("10.00"),
        available_seats=10,
    )

    response = db_client.put(
        "/api/events/999999",
        json=_update_payload(dummy),
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


def test_update_duplicate_event_code_on_other_event_returns_409(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Changing event_code to another event's code returns 409 Conflict."""
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="dupupdadmin@example.com", role="admin"
    )
    _seed_event(db_session, event_code="EVT-EXISTING-01")
    target = _seed_event(db_session, event_code="EVT-TARGET-02")

    response = db_client.put(
        f"/api/events/{target.id}",
        json=_update_payload(target, event_code="EVT-EXISTING-01"),
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 409


@pytest.mark.parametrize(
    "invalid_overrides",
    [
        {"ticket_price": "-10.00"},
        {"available_seats": -1},
        {"available_seats": 10.5},
        {"event_datetime": (datetime.now(UTC) - timedelta(days=1)).isoformat()},
        {"event_datetime": "2027-08-01T12:00:00"},
    ],
)
def test_update_event_rejects_invalid_values_with_422(
    db_client: TestClient,
    db_session: Session,
    invalid_overrides: dict[str, object],
) -> None:
    """Invalid price, negative/fractional seats, or past/naive dates return 422."""
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="valupdadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=20)

    response = db_client.put(
        f"/api/events/{event.id}",
        json=_update_payload(event, **invalid_overrides),
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


def test_update_event_cannot_increase_available_seats_above_current_inventory(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Normal update cannot bypass dedicated add-seats workflow to increase seats."""
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="seatadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=50)

    response = db_client.put(
        f"/api/events/{event.id}",
        json=_update_payload(event, available_seats=75),
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 409
    db_session.refresh(event)
    assert event.available_seats == 50
