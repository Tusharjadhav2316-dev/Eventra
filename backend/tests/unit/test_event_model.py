from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.event import Event


def _make_event(**overrides: object) -> Event:
    defaults: dict[str, object] = {
        "event_code": "EVT-2027-001",
        "name": "Engineering Craft Summit",
        "venue": "Bengaluru Hall",
        "category": "Technology",
        "event_datetime": datetime.now(UTC) + timedelta(days=30),
        "ticket_price": Decimal("1499.50"),
        "available_seats": 100,
    }
    defaults.update(overrides)
    return Event(**defaults)


def test_create_event_persists_decimal_price_and_utc_timestamps(
    db_session: Session,
) -> None:
    """A valid Event persists exact Decimal price, seats, and UTC timestamps."""
    event = _make_event()
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)

    assert event.id is not None
    assert event.event_code == "EVT-2027-001"
    assert isinstance(event.ticket_price, Decimal)
    assert event.ticket_price == Decimal("1499.50")
    assert event.available_seats == 100
    assert event.event_datetime.tzinfo is not None
    assert event.created_at.tzinfo is not None
    assert event.updated_at.tzinfo is not None


def test_event_allows_zero_price_and_zero_available_seats(
    db_session: Session,
) -> None:
    """Free events (price 0.00) and sold-out events (0 seats) are valid."""
    event = _make_event(
        event_code="EVT-FREE-001",
        ticket_price=Decimal("0.00"),
        available_seats=0,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)

    assert event.ticket_price == Decimal("0.00")
    assert event.available_seats == 0


def test_event_duplicate_event_code_rejected(db_session: Session) -> None:
    """Database UNIQUE constraint must reject duplicate event_code values."""
    first = _make_event(event_code="EVT-DUP-01")
    second = _make_event(event_code="EVT-DUP-01", name="Another Event")
    db_session.add(first)
    db_session.commit()

    db_session.add(second)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


@pytest.mark.parametrize(
    "missing_field",
    [
        "event_code",
        "name",
        "venue",
        "category",
        "event_datetime",
        "ticket_price",
        "available_seats",
    ],
)
def test_event_required_fields_reject_null(
    db_session: Session,
    missing_field: str,
) -> None:
    """Required Event fields must reject NULL values at the database level."""
    event = _make_event(**{missing_field: None})
    db_session.add(event)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_event_negative_ticket_price_rejected(db_session: Session) -> None:
    """Database CHECK constraint must reject negative ticket_price."""
    event = _make_event(event_code="EVT-NEG-PRICE", ticket_price=Decimal("-0.01"))
    db_session.add(event)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_event_negative_available_seats_rejected(db_session: Session) -> None:
    """Database CHECK constraint must reject negative available_seats."""
    event = _make_event(event_code="EVT-NEG-SEATS", available_seats=-1)
    db_session.add(event)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
