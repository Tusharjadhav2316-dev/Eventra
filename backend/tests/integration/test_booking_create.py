from datetime import UTC, datetime, timedelta
from decimal import Decimal

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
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
    event_code: str = "EVT-BOOK-01",
    available_seats: int = 10,
    ticket_price: Decimal = Decimal("500.00"),
    days_offset: int = 10,
    seconds_offset: int = 0,
) -> Event:
    event = Event(
        event_code=event_code,
        name="Booking Test Concert",
        venue="Bengaluru Arena",
        category="Music",
        event_datetime=datetime.now(UTC) + timedelta(days=days_offset, seconds=seconds_offset),
        ticket_price=ticket_price,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def test_customer_can_book_single_ticket_and_deducts_inventory(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-01/03/04/07: Authenticated customer books 1 ticket and persists CONFIRMED booking."""
    customer, token = _create_user_and_token(db_client, db_session, email="booksingle@example.com")
    event = _seed_event(db_session, available_seats=10, ticket_price=Decimal("499.50"))

    response = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 201
    data = response.json()
    assert isinstance(data["id"], int)
    assert data["user_id"] == customer.id
    assert data["event_id"] == event.id
    assert data["tickets"] == 1
    assert data["unit_price"] == "499.50"
    assert data["total_price"] == "499.50"
    assert data["status"] == "CONFIRMED"
    booked_at = datetime.fromisoformat(data["booking_datetime"])
    assert booked_at.tzinfo is not None

    db_session.refresh(event)
    assert event.available_seats == 9

    persisted = db_session.get(Booking, data["id"])
    assert persisted is not None
    assert persisted.user_id == customer.id
    assert persisted.event_id == event.id
    assert persisted.status == "CONFIRMED"


def test_customer_can_book_multiple_tickets_and_computes_decimal_total(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-02/05/06: Multi-ticket booking calculates exact Decimal unit_price * tickets."""
    _, token = _create_user_and_token(db_client, db_session, email="bookmulti@example.com")
    event = _seed_event(db_session, available_seats=10, ticket_price=Decimal("499.95"))

    response = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 201
    data = response.json()
    assert data["tickets"] == 3
    assert data["unit_price"] == "499.95"
    assert data["total_price"] == "1499.85"

    db_session.refresh(event)
    assert event.available_seats == 7


def test_booking_all_remaining_seats_leaves_zero_and_blocks_next_booking(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-14/15: Booking exact remaining seats succeeds with 0 left; next request gets 409."""
    _, token = _create_user_and_token(db_client, db_session, email="bookall@example.com")
    event = _seed_event(db_session, available_seats=4)

    first = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 4},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert first.status_code == 201
    db_session.refresh(event)
    assert event.available_seats == 0

    second = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert second.status_code == 409

    bookings = db_session.scalars(select(Booking).where(Booking.event_id == event.id)).all()
    assert len(bookings) == 1
    db_session.refresh(event)
    assert event.available_seats == 0


def test_unauthenticated_and_invalid_jwt_booking_returns_401(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-08/09: Missing, malformed, or expired JWT returns 401 and leaves seats intact."""
    customer, _ = _create_user_and_token(db_client, db_session, email="bookauth@example.com")
    event = _seed_event(db_session, available_seats=8)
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

    missing = db_client.post(f"/api/events/{event.id}/book", json={"tickets": 1})
    malformed = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1},
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    expired = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1},
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    for resp in (missing, malformed, expired):
        assert resp.status_code == 401
        assert resp.headers.get("www-authenticate") == "Bearer"

    bookings = db_session.scalars(select(Booking).where(Booking.event_id == event.id)).all()
    assert bookings == []
    db_session.refresh(event)
    assert event.available_seats == 8


def test_booking_nonexistent_event_returns_404(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-10: Booking a missing event returns 404 Not Found with domain message."""
    _, token = _create_user_and_token(db_client, db_session, email="book404@example.com")

    response = db_client.post(
        "/api/events/999999/book",
        json={"tickets": 1},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Event not found."
    assert db_session.scalars(select(Booking)).all() == []


def test_booking_already_started_event_returns_409(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-11: Booking an event whose start time has passed returns 409 without side effects."""
    _, token = _create_user_and_token(db_client, db_session, email="bookpast@example.com")
    event = _seed_event(db_session, available_seats=10, days_offset=0, seconds_offset=-60)

    response = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 409
    assert db_session.scalars(select(Booking).where(Booking.event_id == event.id)).all() == []
    db_session.refresh(event)
    assert event.available_seats == 10


def test_booking_sold_out_and_insufficient_seats_return_409(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-12/13: Sold-out or insufficient seat count returns 409 without altering seats."""
    _, token = _create_user_and_token(db_client, db_session, email="book409@example.com")
    sold_out = _seed_event(db_session, event_code="EVT-SOLDOUT-01", available_seats=0)
    limited = _seed_event(db_session, event_code="EVT-LIMITED-01", available_seats=5)

    sold_out_resp = db_client.post(
        f"/api/events/{sold_out.id}/book",
        json={"tickets": 1},
        headers={"Authorization": f"Bearer {token}"},
    )
    insufficient_resp = db_client.post(
        f"/api/events/{limited.id}/book",
        json={"tickets": 6},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert sold_out_resp.status_code == 409
    assert insufficient_resp.status_code == 409
    assert db_session.scalars(select(Booking)).all() == []
    db_session.refresh(sold_out)
    db_session.refresh(limited)
    assert sold_out.available_seats == 0
    assert limited.available_seats == 5


@pytest.mark.parametrize(
    "invalid_payload",
    [
        {"tickets": 0},
        {"tickets": -1},
        {"tickets": -5},
        {"tickets": 1.5},
        {"tickets": 2.7},
        {"tickets": True},
        {"tickets": False},
        {"tickets": "2"},
        {"tickets": None},
        {},
    ],
)
def test_booking_rejects_invalid_ticket_quantities_with_422(
    db_client: TestClient,
    db_session: Session,
    invalid_payload: dict[str, object],
) -> None:
    """Strict integer validation rejects 0, negatives, floats, booleans, strings, null, missing."""
    _, token = _create_user_and_token(db_client, db_session, email="book422@example.com")
    event = _seed_event(db_session, available_seats=10)

    response = db_client.post(
        f"/api/events/{event.id}/book",
        json=invalid_payload,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422
    assert db_session.scalars(select(Booking).where(Booking.event_id == event.id)).all() == []
    db_session.refresh(event)
    assert event.available_seats == 10


def test_booking_rejects_unexpected_fields_like_user_id_with_422(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Extra fields such as user_id are rejected with 422 via ConfigDict(extra='forbid')."""
    _, token_a = _create_user_and_token(db_client, db_session, email="bookowna@example.com")
    user_b, _ = _create_user_and_token(db_client, db_session, email="bookownb@example.com")
    event = _seed_event(db_session, available_seats=10)

    response = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1, "user_id": user_b.id},
        headers={"Authorization": f"Bearer {token_a}"},
    )

    assert response.status_code == 422
    assert db_session.scalars(select(Booking).where(Booking.event_id == event.id)).all() == []
    db_session.refresh(event)
    assert event.available_seats == 10


def test_booking_preserves_price_snapshot_after_event_price_changes(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """BOOK-16/17: Later admin price edits do not change existing booking snapshot prices."""
    _, customer_token = _create_user_and_token(
        db_client, db_session, email="booksnapcust@example.com"
    )
    _, admin_token = _create_user_and_token(
        db_client, db_session, email="booksnapadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=10, ticket_price=Decimal("500.00"))

    book_resp = db_client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {customer_token}"},
    )
    assert book_resp.status_code == 201
    booking_id = book_resp.json()["id"]

    update_resp = db_client.put(
        f"/api/events/{event.id}",
        json={
            "event_code": event.event_code,
            "name": event.name,
            "venue": event.venue,
            "category": event.category,
            "event_datetime": (datetime.now(UTC) + timedelta(days=12)).isoformat(),
            "ticket_price": "950.00",
            "available_seats": 7,
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert update_resp.status_code == 200

    persisted = db_session.get(Booking, booking_id)
    assert persisted is not None
    assert persisted.unit_price == Decimal("500.00")
    assert persisted.total_price == Decimal("1500.00")


def test_booking_rolls_back_atomically_on_commit_failure(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """BOOK-18/19: Database commit failure rolls back seat deduction and booking insert."""
    from app.schemas.bookings import BookingCreate
    from app.services import booking_service

    customer = User(
        name="Rollback Customer",
        email="bookrollback@example.com",
        hashed_password=hash_password("StrongPassword123!"),
        role="customer",
    )
    db_session.add(customer)
    db_session.commit()
    db_session.refresh(customer)

    event = _seed_event(db_session, event_code="EVT-BOOK-RB-01", available_seats=12)
    event_id = event.id

    def _failing_commit() -> None:
        raise SQLAlchemyError("Simulated commit failure after seat deduction")

    monkeypatch.setattr(db_session, "commit", _failing_commit)

    with pytest.raises(SQLAlchemyError):
        booking_service.create_booking(
            db_session,
            user_id=customer.id,
            event_id=event_id,
            payload=BookingCreate(tickets=3),
        )

    db_session.expire_all()
    persisted_event = db_session.get(Event, event_id)
    assert persisted_event is not None
    assert persisted_event.available_seats == 12
    assert db_session.scalars(select(Booking).where(Booking.event_id == event_id)).all() == []


def test_booking_rolls_back_real_postgres_integrity_error_after_seat_deduction(
    test_engine: Engine,
) -> None:
    """Real PostgreSQL FK failure during INSERT rolls back the preceding seat decrement."""
    from app.schemas.bookings import BookingCreate
    from app.services import booking_service

    with Session(bind=test_engine) as setup_session:
        event = _seed_event(setup_session, event_code="EVT-BOOK-PG-RB", available_seats=10)
        event_id = event.id

    try:
        with Session(bind=test_engine) as tx_session:
            with pytest.raises(IntegrityError):
                booking_service.create_booking(
                    tx_session,
                    user_id=999_999_999,
                    event_id=event_id,
                    payload=BookingCreate(tickets=3),
                )

        with Session(bind=test_engine) as verify_session:
            persisted_event = verify_session.get(Event, event_id)
            assert persisted_event is not None
            assert persisted_event.available_seats == 10
            assert (
                verify_session.scalars(select(Booking).where(Booking.event_id == event_id)).all()
                == []
            )
    finally:
        with Session(bind=test_engine) as cleanup_session:
            target = cleanup_session.get(Event, event_id)
            if target is not None:
                cleanup_session.delete(target)
                cleanup_session.commit()
