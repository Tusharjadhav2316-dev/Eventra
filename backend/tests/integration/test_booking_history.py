from datetime import UTC, datetime, timedelta
from decimal import Decimal

import jwt
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User


def _create_user_and_token(
    db_client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: str = "customer",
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
    event_code: str,
    name: str = "History Event",
    venue: str = "Bengaluru Hall",
    category: str = "Technology",
    days_offset: int = 10,
    ticket_price: Decimal = Decimal("500.00"),
    available_seats: int = 50,
) -> Event:
    event = Event(
        event_code=event_code,
        name=name,
        venue=venue,
        category=category,
        event_datetime=datetime.now(UTC) + timedelta(days=days_offset),
        ticket_price=ticket_price,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def _seed_booking(
    db_session: Session,
    *,
    user_id: int,
    event_id: int,
    tickets: int,
    unit_price: Decimal,
    booking_datetime: datetime,
    status: str = "CONFIRMED",
) -> Booking:
    booking = Booking(
        user_id=user_id,
        event_id=event_id,
        tickets=tickets,
        unit_price=unit_price,
        total_price=unit_price * tickets,
        booking_datetime=booking_datetime,
        status=status,
    )
    db_session.add(booking)
    db_session.commit()
    db_session.refresh(booking)
    return booking


def test_customer_can_retrieve_booking_history_with_event_summary(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated user gets 200 OK with booking fields, Decimal prices, and event summary."""
    customer, token = _create_user_and_token(db_client, db_session, email="histfull@example.com")
    event1 = _seed_event(
        db_session,
        event_code="EVT-HIST-01",
        name="Python Craft Summit",
        venue="Bengaluru Convention Center",
        category="Technology",
        days_offset=10,
        ticket_price=Decimal("499.95"),
    )
    event2 = _seed_event(
        db_session,
        event_code="EVT-HIST-02",
        name="Acoustic Evening",
        venue="Mumbai Amphitheatre",
        category="Music",
        days_offset=20,
        ticket_price=Decimal("1200.00"),
    )

    t1 = datetime.now(UTC) - timedelta(hours=2)
    t2 = datetime.now(UTC) - timedelta(hours=1)
    b1 = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event1.id,
        tickets=3,
        unit_price=Decimal("499.95"),
        booking_datetime=t1,
    )
    b2 = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event2.id,
        tickets=2,
        unit_price=Decimal("1200.00"),
        booking_datetime=t2,
    )

    response = db_client.get(
        "/api/bookings/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 2

    newest, older = payload[0], payload[1]
    assert newest["id"] == b2.id
    assert newest["user_id"] == customer.id
    assert newest["event_id"] == event2.id
    assert newest["tickets"] == 2
    assert newest["unit_price"] == "1200.00"
    assert newest["total_price"] == "2400.00"
    assert newest["status"] == "CONFIRMED"
    assert datetime.fromisoformat(newest["booking_datetime"]).tzinfo is not None
    assert set(newest["event"].keys()) == {
        "id",
        "event_code",
        "name",
        "venue",
        "category",
        "event_datetime",
    }
    assert newest["event"]["id"] == event2.id
    assert newest["event"]["event_code"] == "EVT-HIST-02"
    assert newest["event"]["name"] == "Acoustic Evening"
    assert newest["event"]["venue"] == "Mumbai Amphitheatre"
    assert newest["event"]["category"] == "Music"
    assert datetime.fromisoformat(newest["event"]["event_datetime"]).tzinfo is not None

    assert older["id"] == b1.id
    assert older["tickets"] == 3
    assert older["unit_price"] == "499.95"
    assert older["total_price"] == "1499.85"
    assert older["event"]["event_code"] == "EVT-HIST-01"


def test_booking_history_isolates_bookings_strictly_by_owner(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """User A, User B, and even an Admin only see their own respective bookings."""
    user_a, token_a = _create_user_and_token(db_client, db_session, email="hista@example.com")
    user_b, token_b = _create_user_and_token(db_client, db_session, email="histb@example.com")
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="histadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, event_code="EVT-HIST-ISO")

    now = datetime.now(UTC)
    booking_a = _seed_booking(
        db_session,
        user_id=user_a.id,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("500.00"),
        booking_datetime=now - timedelta(minutes=10),
    )
    booking_b = _seed_booking(
        db_session,
        user_id=user_b.id,
        event_id=event.id,
        tickets=2,
        unit_price=Decimal("500.00"),
        booking_datetime=now - timedelta(minutes=5),
    )

    resp_a = db_client.get("/api/bookings/me", headers={"Authorization": f"Bearer {token_a}"})
    resp_b = db_client.get("/api/bookings/me", headers={"Authorization": f"Bearer {token_b}"})
    resp_admin = db_client.get(
        "/api/bookings/me", headers={"Authorization": f"Bearer {admin_token}"}
    )

    assert resp_a.status_code == 200
    assert [item["id"] for item in resp_a.json()] == [booking_a.id]

    assert resp_b.status_code == 200
    assert [item["id"] for item in resp_b.json()] == [booking_b.id]

    assert resp_admin.status_code == 200
    assert resp_admin.json() == []


def test_booking_history_ignores_client_supplied_user_id_query_param(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Client-supplied ?user_id=<other> never leaks another user's bookings."""
    user_a, token_a = _create_user_and_token(db_client, db_session, email="histqpa@example.com")
    user_b, _ = _create_user_and_token(db_client, db_session, email="histqpb@example.com")
    event = _seed_event(db_session, event_code="EVT-HIST-QP")

    now = datetime.now(UTC)
    booking_a = _seed_booking(
        db_session,
        user_id=user_a.id,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("500.00"),
        booking_datetime=now - timedelta(minutes=5),
    )
    _seed_booking(
        db_session,
        user_id=user_b.id,
        event_id=event.id,
        tickets=4,
        unit_price=Decimal("500.00"),
        booking_datetime=now,
    )

    response = db_client.get(
        f"/api/bookings/me?user_id={user_b.id}",
        headers={"Authorization": f"Bearer {token_a}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert [item["id"] for item in data] == [booking_a.id]
    assert all(item["user_id"] == user_a.id for item in data)


def test_booking_history_returns_empty_list_when_user_has_no_bookings(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated user with zero bookings receives 200 OK and []."""
    _, token = _create_user_and_token(db_client, db_session, email="histempty@example.com")

    response = db_client.get(
        "/api/bookings/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json() == []


def test_booking_history_includes_both_confirmed_and_cancelled_bookings(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """History preserves both CONFIRMED and CANCELLED bookings with original statuses."""
    customer, token = _create_user_and_token(db_client, db_session, email="histstatus@example.com")
    event = _seed_event(db_session, event_code="EVT-HIST-STAT")
    now = datetime.now(UTC)

    confirmed = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=2,
        unit_price=Decimal("500.00"),
        booking_datetime=now - timedelta(minutes=20),
        status="CONFIRMED",
    )
    cancelled = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=3,
        unit_price=Decimal("500.00"),
        booking_datetime=now - timedelta(minutes=10),
        status="CANCELLED",
    )

    response = db_client.get(
        "/api/bookings/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert [(item["id"], item["status"]) for item in data] == [
        (cancelled.id, "CANCELLED"),
        (confirmed.id, "CONFIRMED"),
    ]


def test_booking_history_preserves_price_snapshots_after_event_price_change(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Updating event ticket_price afterward does not alter stored history snapshots."""
    _, customer_token = _create_user_and_token(
        db_client, db_session, email="histsnapcust@example.com"
    )
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="histsnapadmin@example.com", role="admin"
    )
    event = _seed_event(
        db_session,
        event_code="EVT-HIST-SNAP",
        ticket_price=Decimal("350.00"),
        available_seats=20,
    )

    book_resp = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {customer_token}"},
    )
    assert book_resp.status_code == 201

    update_resp = db_client.put(
        f"/api/events/{event.id}",
        json={
            "event_code": event.event_code,
            "name": event.name,
            "venue": event.venue,
            "category": event.category,
            "event_datetime": (datetime.now(UTC) + timedelta(days=12)).isoformat(),
            "ticket_price": "900.00",
            "available_seats": 17,
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert update_resp.status_code == 200

    history_resp = db_client.get(
        "/api/bookings/me",
        headers={"Authorization": f"Bearer {customer_token}"},
    )
    assert history_resp.status_code == 200
    data = history_resp.json()
    assert len(data) == 1
    assert data[0]["tickets"] == 3
    assert data[0]["unit_price"] == "350.00"
    assert data[0]["total_price"] == "1050.00"


def test_booking_history_orders_deterministically_newest_first_then_id_desc(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Ordering strictly uses booking_datetime DESC, then id DESC for identical timestamps."""
    customer, token = _create_user_and_token(db_client, db_session, email="historder@example.com")
    event = _seed_event(db_session, event_code="EVT-HIST-ORD")

    base_ts = datetime(2026, 12, 10, 12, 0, 0, tzinfo=UTC)
    older = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("500.00"),
        booking_datetime=base_ts - timedelta(hours=2),
    )
    same_ts_first = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("500.00"),
        booking_datetime=base_ts,
    )
    same_ts_second = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("500.00"),
        booking_datetime=base_ts,
    )
    newest = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("500.00"),
        booking_datetime=base_ts + timedelta(hours=2),
    )

    response = db_client.get(
        "/api/bookings/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [
        newest.id,
        same_ts_second.id,
        same_ts_first.id,
        older.id,
    ]


def test_booking_history_requires_valid_bearer_jwt(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Missing, malformed, or expired JWT returns 401 with WWW-Authenticate: Bearer."""
    customer, _ = _create_user_and_token(db_client, db_session, email="histauth@example.com")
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

    missing = db_client.get("/api/bookings/me")
    malformed = db_client.get(
        "/api/bookings/me",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    expired = db_client.get(
        "/api/bookings/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    for resp in (missing, malformed, expired):
        assert resp.status_code == 401
        assert resp.headers.get("www-authenticate") == "Bearer"
