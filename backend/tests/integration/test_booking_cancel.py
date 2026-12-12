from datetime import UTC, datetime, timedelta
from decimal import Decimal

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.exc import DataError, SQLAlchemyError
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
    event_code: str = "EVT-CANC-01",
    available_seats: int = 10,
    ticket_price: Decimal = Decimal("450.00"),
    event_datetime: datetime | None = None,
) -> Event:
    event = Event(
        event_code=event_code,
        name="Cancellation Test Event",
        venue="Bengaluru Auditorium",
        category="Technology",
        event_datetime=event_datetime or (datetime.now(UTC) + timedelta(days=10)),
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
    tickets: int = 3,
    unit_price: Decimal = Decimal("450.00"),
    booking_datetime: datetime | None = None,
    status: str = "CONFIRMED",
) -> Booking:
    booking = Booking(
        user_id=user_id,
        event_id=event_id,
        tickets=tickets,
        unit_price=unit_price,
        total_price=unit_price * tickets,
        booking_datetime=booking_datetime or (datetime.now(UTC) - timedelta(hours=1)),
        status=status,
    )
    db_session.add(booking)
    db_session.commit()
    db_session.refresh(booking)
    return booking


def test_customer_can_cancel_own_confirmed_booking_and_restore_seats(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Owner cancels CONFIRMED booking before start: 200 OK, CANCELLED, seats restored."""
    customer, token = _create_user_and_token(db_client, db_session, email="cancown@example.com")
    event = _seed_event(db_session, available_seats=7, ticket_price=Decimal("499.95"))
    original_ts = datetime(2026, 12, 10, 9, 30, 0, tzinfo=UTC)
    booking = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=3,
        unit_price=Decimal("499.95"),
        booking_datetime=original_ts,
        status="CONFIRMED",
    )

    response = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == booking.id
    assert data["user_id"] == customer.id
    assert data["event_id"] == event.id
    assert data["tickets"] == 3
    assert data["unit_price"] == "499.95"
    assert data["total_price"] == "1499.85"
    assert data["status"] == "CANCELLED"
    assert datetime.fromisoformat(data["booking_datetime"]) == original_ts

    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == "CANCELLED"
    assert booking.tickets == 3
    assert booking.unit_price == Decimal("499.95")
    assert booking.total_price == Decimal("1499.85")
    assert booking.booking_datetime == original_ts
    assert event.available_seats == 10


def test_cancellation_preserves_booking_snapshot_even_if_event_price_changed(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Cancelling a booking after an admin updates event price preserves original snapshots."""
    customer, token = _create_user_and_token(db_client, db_session, email="cancsnap@example.com")
    event = _seed_event(db_session, available_seats=10, ticket_price=Decimal("800.00"))
    booking = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=2,
        unit_price=Decimal("500.00"),
        status="CONFIRMED",
    )

    response = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["unit_price"] == "500.00"
    assert data["total_price"] == "1000.00"
    assert data["tickets"] == 2
    db_session.refresh(event)
    assert event.available_seats == 12


def test_cancel_booking_requires_valid_bearer_jwt(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Missing, malformed, or expired Bearer JWT returns 401 and leaves booking unchanged."""
    customer, _ = _create_user_and_token(db_client, db_session, email="cancauth@example.com")
    event = _seed_event(db_session, available_seats=10)
    booking = _seed_booking(db_session, user_id=customer.id, event_id=event.id, tickets=2)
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

    missing = db_client.post(f"/api/bookings/{booking.id}/cancel")
    malformed = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    expired = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    for resp in (missing, malformed, expired):
        assert resp.status_code == 401
        assert resp.headers.get("www-authenticate") == "Bearer"

    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == "CONFIRMED"
    assert event.available_seats == 10


def test_customer_and_admin_cannot_cancel_another_users_booking_returns_403(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Another customer or an admin receives 403 and does not mutate booking or seats."""
    owner, _ = _create_user_and_token(db_client, db_session, email="cancowner@example.com")
    _, other_customer_token = _create_user_and_token(
        db_client, db_session, email="cancother@example.com"
    )
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="cancadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=8)
    booking = _seed_booking(db_session, user_id=owner.id, event_id=event.id, tickets=4)

    for token in (other_customer_token, admin_token):
        resp = db_client.post(
            f"/api/bookings/{booking.id}/cancel",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert resp.status_code == 403
        assert resp.json()["detail"] == "You are not authorized to cancel this booking."

    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == "CONFIRMED"
    assert event.available_seats == 8


def test_cancel_missing_booking_returns_404(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Cancelling a nonexistent booking returns 404 with exact approved message."""
    _, token = _create_user_and_token(db_client, db_session, email="canc404@example.com")

    response = db_client.post(
        "/api/bookings/999999/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Booking not found."


def test_duplicate_cancellation_returns_409_and_does_not_restore_seats_twice(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Second cancellation on already CANCELLED booking returns 409 with seats unchanged."""
    customer, token = _create_user_and_token(db_client, db_session, email="cancdup@example.com")
    event = _seed_event(db_session, available_seats=7)
    booking = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=3,
        status="CONFIRMED",
    )

    first = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert first.status_code == 200
    db_session.refresh(event)
    assert event.available_seats == 10

    second = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert second.status_code == 409
    assert second.json()["detail"] == "Booking is already cancelled."

    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == "CANCELLED"
    assert event.available_seats == 10


def test_cancel_after_event_started_returns_409_and_leaves_state_unchanged(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Cancellation after event start fails with 409 and preserves booking and inventory."""
    customer, token = _create_user_and_token(db_client, db_session, email="cancpast@example.com")
    event = _seed_event(
        db_session,
        event_code="EVT-CANC-PAST",
        available_seats=6,
        event_datetime=datetime.now(UTC) - timedelta(minutes=5),
    )
    booking = _seed_booking(db_session, user_id=customer.id, event_id=event.id, tickets=4)

    response = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Event has already started."
    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == "CONFIRMED"
    assert event.available_seats == 6


def test_cancel_at_exact_event_start_boundary_utc_returns_409(
    db_client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Cancellation at event.event_datetime == now(UTC) is rejected with 409."""
    customer, token = _create_user_and_token(db_client, db_session, email="cancexact@example.com")
    fixed_now = datetime(2027, 6, 15, 14, 0, 0, tzinfo=UTC)
    event = _seed_event(
        db_session,
        event_code="EVT-CANC-EXACT",
        available_seats=5,
        event_datetime=fixed_now,
    )
    booking = _seed_booking(db_session, user_id=customer.id, event_id=event.id, tickets=2)

    class _FixedDateTime:
        @staticmethod
        def now(tz: object = None) -> datetime:
            assert tz is UTC
            return fixed_now

    monkeypatch.setattr("app.services.booking_service.datetime", _FixedDateTime)

    response = db_client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 409
    assert response.json()["detail"] == "Event has already started."
    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == "CONFIRMED"
    assert event.available_seats == 5


def test_cancel_rolls_back_atomically_on_commit_failure(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Database failure on commit rolls back both status='CANCELLED' and seat restoration."""
    from app.services import booking_service

    customer = User(
        name="Cancel Rollback User",
        email="cancrb@example.com",
        hashed_password=hash_password("StrongPassword123!"),
        role="customer",
    )
    db_session.add(customer)
    db_session.commit()
    db_session.refresh(customer)

    event = _seed_event(db_session, event_code="EVT-CANC-RB", available_seats=7)
    booking = _seed_booking(
        db_session,
        user_id=customer.id,
        event_id=event.id,
        tickets=3,
        status="CONFIRMED",
    )

    def _failing_commit() -> None:
        raise SQLAlchemyError("Simulated cancellation commit failure")

    monkeypatch.setattr(db_session, "commit", _failing_commit)

    with pytest.raises(SQLAlchemyError):
        booking_service.cancel_booking(db_session, booking_id=booking.id, user_id=customer.id)

    db_session.expire_all()
    persisted_booking = db_session.get(Booking, booking.id)
    persisted_event = db_session.get(Event, event.id)
    assert persisted_booking is not None
    assert persisted_booking.status == "CONFIRMED"
    assert persisted_event is not None
    assert persisted_event.available_seats == 7


def test_cancel_rolls_back_real_postgres_error_after_seat_restoration(
    test_engine: Engine,
) -> None:
    """Real PostgreSQL integer overflow on commit rolls back both booking and event changes."""
    from app.services import booking_service

    with Session(bind=test_engine) as setup_session:
        customer = User(
            name="PG Rollback Cancel User",
            email="cancpgrollback@example.com",
            hashed_password=hash_password("StrongPassword123!"),
            role="customer",
        )
        setup_session.add(customer)
        setup_session.flush()

        event = Event(
            event_code="EVT-CANC-PGRB",
            name="Overflow Rollback Test",
            venue="Hall X",
            category="Tech",
            event_datetime=datetime.now(UTC) + timedelta(days=5),
            ticket_price=Decimal("100.00"),
            available_seats=2_147_483_646,
        )
        setup_session.add(event)
        setup_session.flush()

        booking = Booking(
            user_id=customer.id,
            event_id=event.id,
            tickets=3,
            unit_price=Decimal("100.00"),
            total_price=Decimal("300.00"),
            booking_datetime=datetime.now(UTC) - timedelta(hours=1),
            status="CONFIRMED",
        )
        setup_session.add(booking)
        setup_session.commit()
        customer_id, event_id, booking_id = customer.id, event.id, booking.id

    try:
        with Session(bind=test_engine) as tx_session:
            with pytest.raises(DataError):
                booking_service.cancel_booking(
                    tx_session,
                    booking_id=booking_id,
                    user_id=customer_id,
                )

        with Session(bind=test_engine) as verify_session:
            persisted_booking = verify_session.get(Booking, booking_id)
            persisted_event = verify_session.get(Event, event_id)
            assert persisted_booking is not None
            assert persisted_booking.status == "CONFIRMED"
            assert persisted_event is not None
            assert persisted_event.available_seats == 2_147_483_646
    finally:
        with Session(bind=test_engine) as cleanup_session:
            b = cleanup_session.get(Booking, booking_id)
            if b is not None:
                cleanup_session.delete(b)
                cleanup_session.flush()
            e = cleanup_session.get(Event, event_id)
            if e is not None:
                cleanup_session.delete(e)
            u = cleanup_session.get(User, customer_id)
            if u is not None:
                cleanup_session.delete(u)
            cleanup_session.commit()
