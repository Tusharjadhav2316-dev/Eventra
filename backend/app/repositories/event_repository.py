from datetime import datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.event import Event


def get_by_id(db: Session, event_id: int) -> Event | None:
    """Fetch an event by primary key ID."""
    return db.get(Event, event_id)


def get_by_event_code(db: Session, event_code: str) -> Event | None:
    """Fetch an event by its unique event_code."""
    return db.scalar(select(Event).where(Event.event_code == event_code))


def create(
    db: Session,
    *,
    event_code: str,
    name: str,
    venue: str,
    category: str,
    event_datetime: datetime,
    ticket_price: Decimal,
    available_seats: int,
) -> Event:
    """Stage a new Event row in the current database session."""
    event = Event(
        event_code=event_code,
        name=name,
        venue=venue,
        category=category,
        event_datetime=event_datetime,
        ticket_price=ticket_price,
        available_seats=available_seats,
    )
    db.add(event)
    return event


def has_bookings(db: Session, event_id: int) -> bool:
    """Return True if any confirmed or cancelled booking references the event."""
    booking_id = db.scalar(select(Booking.id).where(Booking.event_id == event_id).limit(1))
    return booking_id is not None


def delete(db: Session, event: Event) -> None:
    """Mark an Event row for deletion in the current database session."""
    db.delete(event)
