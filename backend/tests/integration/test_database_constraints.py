from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User


def _seed_user(db_session: Session, email: str = "rel@example.com") -> User:
    user = User(
        name="Relationship User",
        email=email,
        hashed_password="$argon2id$hash",
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def _seed_event(db_session: Session, code: str = "EVT-REL-001") -> Event:
    event = Event(
        event_code=code,
        name="Tech Talk",
        venue="Main Auditorium",
        category="Technology",
        event_datetime=datetime.now(UTC) + timedelta(days=15),
        ticket_price=Decimal("300.00"),
        available_seats=40,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def test_one_user_can_have_many_bookings(db_session: Session) -> None:
    """User.bookings and Booking.user reflect a one-to-many relationship."""
    user = _seed_user(db_session)
    event_a = _seed_event(db_session, "EVT-REL-A")
    event_b = _seed_event(db_session, "EVT-REL-B")

    b1 = Booking(
        user_id=user.id,
        event_id=event_a.id,
        tickets=1,
        unit_price=event_a.ticket_price,
        total_price=event_a.ticket_price,
    )
    b2 = Booking(
        user_id=user.id,
        event_id=event_b.id,
        tickets=2,
        unit_price=event_b.ticket_price,
        total_price=event_b.ticket_price * 2,
    )
    db_session.add_all([b1, b2])
    db_session.commit()
    db_session.refresh(user)

    assert len(user.bookings) == 2
    assert {b.event_id for b in user.bookings} == {event_a.id, event_b.id}
    assert b1.user.id == user.id


def test_one_event_can_have_many_bookings(db_session: Session) -> None:
    """Event.bookings and Booking.event reflect a one-to-many relationship."""
    user_a = _seed_user(db_session, "u1@example.com")
    user_b = _seed_user(db_session, "u2@example.com")
    event = _seed_event(db_session, "EVT-MANY-01")

    b1 = Booking(
        user_id=user_a.id,
        event_id=event.id,
        tickets=2,
        unit_price=event.ticket_price,
        total_price=event.ticket_price * 2,
    )
    b2 = Booking(
        user_id=user_b.id,
        event_id=event.id,
        tickets=1,
        unit_price=event.ticket_price,
        total_price=event.ticket_price,
    )
    db_session.add_all([b1, b2])
    db_session.commit()
    db_session.refresh(event)

    assert len(event.bookings) == 2
    assert {b.user_id for b in event.bookings} == {user_a.id, user_b.id}
    assert b1.event.id == event.id


def test_delete_event_with_bookings_is_restricted(db_session: Session) -> None:
    """ON DELETE RESTRICT must prevent deleting an event that has existing bookings."""
    user = _seed_user(db_session, "keephist@example.com")
    event = _seed_event(db_session, "EVT-LOCKED-01")
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=2,
        unit_price=event.ticket_price,
        total_price=event.ticket_price * 2,
    )
    db_session.add(booking)
    db_session.commit()

    db_session.delete(event)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    persisted_booking = db_session.get(Booking, booking.id)
    assert persisted_booking is not None


def test_delete_event_without_bookings_succeeds(db_session: Session) -> None:
    """An event with zero bookings can be deleted cleanly."""
    event = _seed_event(db_session, "EVT-EMPTY-01")
    event_id = event.id

    db_session.delete(event)
    db_session.commit()

    assert db_session.get(Event, event_id) is None


def test_delete_user_with_bookings_is_restricted(db_session: Session) -> None:
    """ON DELETE RESTRICT must prevent user deletion from destroying booking records."""
    user = _seed_user(db_session, "nodelete@example.com")
    event = _seed_event(db_session, "EVT-USER-LOCK")
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=1,
        unit_price=event.ticket_price,
        total_price=event.ticket_price,
    )
    db_session.add(booking)
    db_session.commit()

    db_session.delete(user)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    assert db_session.get(Booking, booking.id) is not None
