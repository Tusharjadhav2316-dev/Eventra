from datetime import datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.event import Event
from app.schemas.events import EventSearchFilters


def get_by_id(db: Session, event_id: int) -> Event | None:
    """Fetch an event by primary key ID."""
    return db.get(Event, event_id)


def get_by_id_for_update(db: Session, event_id: int) -> Event | None:
    """Fetch and row-lock an event via SELECT ... FOR UPDATE."""
    return db.scalar(
        select(Event)
        .where(Event.id == event_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def get_by_event_code(db: Session, event_code: str) -> Event | None:
    """Fetch an event by its unique event_code."""
    return db.scalar(select(Event).where(Event.event_code == event_code))


def list_upcoming(
    db: Session,
    filters: EventSearchFilters,
    *,
    current_time: datetime,
) -> list[Event]:
    """Query upcoming events matching optional filters directly in PostgreSQL."""
    stmt = select(Event).where(Event.event_datetime > current_time)

    if filters.name and filters.name.strip():
        stmt = stmt.where(Event.name.ilike(f"%{filters.name.strip()}%"))
    if filters.venue and filters.venue.strip():
        stmt = stmt.where(Event.venue.ilike(f"%{filters.venue.strip()}%"))
    if filters.category and filters.category.strip():
        stmt = stmt.where(func.lower(Event.category) == filters.category.strip().lower())
    if filters.start_date is not None:
        stmt = stmt.where(Event.event_datetime >= filters.start_date)
    if filters.end_date is not None:
        stmt = stmt.where(Event.event_datetime <= filters.end_date)
    if filters.min_price is not None:
        stmt = stmt.where(Event.ticket_price >= filters.min_price)
    if filters.max_price is not None:
        stmt = stmt.where(Event.ticket_price <= filters.max_price)

    stmt = (
        stmt.order_by(Event.event_datetime.asc(), Event.id.asc())
        .offset(filters.offset)
        .limit(filters.limit)
    )
    return list(db.scalars(stmt).all())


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
