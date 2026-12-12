from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User


def _create_user_and_event(
    db_session: Session,
    *,
    email: str = "booker@example.com",
    event_code: str = "EVT-BOOK-001",
    ticket_price: Decimal = Decimal("500.00"),
) -> tuple[User, Event]:
    user = User(
        name="Booker User",
        email=email,
        hashed_password="$argon2id$hash",
    )
    event = Event(
        event_code=event_code,
        name="Concert Night",
        venue="City Arena",
        category="Music",
        event_datetime=datetime.now(UTC) + timedelta(days=10),
        ticket_price=ticket_price,
        available_seats=50,
    )
    db_session.add_all([user, event])
    db_session.commit()
    db_session.refresh(user)
    db_session.refresh(event)
    return user, event


def test_create_booking_persists_snapshot_and_confirmed_default(
    db_session: Session,
) -> None:
    """Booking persists quantity, unit_price, total_price, UTC timestamp, and CONFIRMED."""
    user, event = _create_user_and_event(db_session, ticket_price=Decimal("499.50"))
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=3,
        unit_price=event.ticket_price,
        total_price=event.ticket_price * 3,
    )
    db_session.add(booking)
    db_session.commit()
    db_session.refresh(booking)

    assert booking.id is not None
    assert booking.user_id == user.id
    assert booking.event_id == event.id
    assert booking.tickets == 3
    assert booking.unit_price == Decimal("499.50")
    assert booking.total_price == Decimal("1498.50")
    assert booking.status == "CONFIRMED"
    assert booking.booking_datetime is not None
    assert booking.booking_datetime.tzinfo is not None


def test_booking_allows_cancelled_status(db_session: Session) -> None:
    """Booking status allows CANCELLED as a valid lifecycle state."""
    user, event = _create_user_and_event(db_session)
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=1,
        unit_price=event.ticket_price,
        total_price=event.ticket_price,
        status="CANCELLED",
    )
    db_session.add(booking)
    db_session.commit()
    db_session.refresh(booking)

    assert booking.status == "CANCELLED"


@pytest.mark.parametrize("invalid_tickets", [0, -1, -10])
def test_booking_rejects_non_positive_tickets(
    db_session: Session,
    invalid_tickets: int,
) -> None:
    """Database CHECK constraint must enforce tickets >= 1."""
    user, event = _create_user_and_event(db_session)
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=invalid_tickets,
        unit_price=event.ticket_price,
        total_price=Decimal("0.00"),
    )
    db_session.add(booking)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


@pytest.mark.parametrize(
    ("unit_price", "total_price"),
    [
        (Decimal("-1.00"), Decimal("-1.00")),
        (Decimal("-1.00"), Decimal("0.00")),
        (Decimal("100.00"), Decimal("-10.00")),
    ],
)
def test_booking_rejects_negative_monetary_values(
    db_session: Session,
    unit_price: Decimal,
    total_price: Decimal,
) -> None:
    """Database CHECK constraints must reject negative unit_price or total_price."""
    user, event = _create_user_and_event(db_session)
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=1,
        unit_price=unit_price,
        total_price=total_price,
    )
    db_session.add(booking)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_booking_rejects_invalid_status(db_session: Session) -> None:
    """Database CHECK constraint must reject statuses other than CONFIRMED or CANCELLED."""
    user, event = _create_user_and_event(db_session)
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=1,
        unit_price=event.ticket_price,
        total_price=event.ticket_price,
        status="PENDING",
    )
    db_session.add(booking)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_booking_rejects_nonexistent_foreign_keys(db_session: Session) -> None:
    """Foreign key constraints must reject unknown user_id or event_id."""
    user, event = _create_user_and_event(db_session)

    bad_user_booking = Booking(
        user_id=999999,
        event_id=event.id,
        tickets=1,
        unit_price=Decimal("100.00"),
        total_price=Decimal("100.00"),
    )
    db_session.add(bad_user_booking)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    bad_event_booking = Booking(
        user_id=user.id,
        event_id=999999,
        tickets=1,
        unit_price=Decimal("100.00"),
        total_price=Decimal("100.00"),
    )
    db_session.add(bad_event_booking)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_booking_price_snapshot_remains_unchanged_when_event_price_changes(
    db_session: Session,
) -> None:
    """Updating event.ticket_price later must not mutate historical booking prices."""
    user, event = _create_user_and_event(db_session, ticket_price=Decimal("250.00"))
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=2,
        unit_price=event.ticket_price,
        total_price=event.ticket_price * 2,
    )
    db_session.add(booking)
    db_session.commit()

    event.ticket_price = Decimal("999.00")
    db_session.commit()
    db_session.refresh(booking)

    assert booking.unit_price == Decimal("250.00")
    assert booking.total_price == Decimal("500.00")


def test_booking_rejects_inconsistent_total_price(db_session: Session) -> None:
    """Database CHECK constraint must reject total_price != unit_price * tickets."""
    user, event = _create_user_and_event(
        db_session,
        email="mismatch@example.com",
        event_code="EVT-MISMATCH-01",
        ticket_price=Decimal("250.00"),
    )
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=2,
        unit_price=Decimal("250.00"),
        total_price=Decimal("400.00"),
    )
    db_session.add(booking)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
