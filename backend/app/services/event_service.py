from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    DuplicateEventCodeError,
    EventHasBookingsError,
    EventInventoryError,
    EventNotFoundError,
)
from app.models.event import Event
from app.repositories import event_repository
from app.schemas.events import AddSeatsRequest, EventCreate, EventSearchFilters, EventUpdate

POSTGRES_UNIQUE_VIOLATION = "23505"
POSTGRES_FOREIGN_KEY_VIOLATION = "23503"
POSTGRES_INT_MAX = 2_147_483_647
EVENT_CODE_CONSTRAINTS = frozenset({"ix_events_event_code", "uq_events_event_code"})
BOOKING_EVENT_FK_CONSTRAINT = "bookings_event_id_fkey"


def _constraint_info(exc: IntegrityError) -> tuple[str | None, str | None]:
    orig = exc.orig
    if orig is None:
        return None, None
    pgcode = getattr(orig, "pgcode", None)
    diag = getattr(orig, "diag", None)
    constraint_name = getattr(diag, "constraint_name", None)
    return pgcode, constraint_name


def _is_duplicate_event_code_error(exc: IntegrityError) -> bool:
    """Return True only when PostgreSQL reports a unique violation on events.event_code."""
    pgcode, constraint_name = _constraint_info(exc)
    return pgcode == POSTGRES_UNIQUE_VIOLATION and constraint_name in EVENT_CODE_CONSTRAINTS


def _is_booking_fk_restrict_error(exc: IntegrityError) -> bool:
    """Return True only when PostgreSQL rejects deleting an event referenced by bookings."""
    pgcode, constraint_name = _constraint_info(exc)
    return (
        pgcode == POSTGRES_FOREIGN_KEY_VIOLATION and constraint_name == BOOKING_EVENT_FK_CONSTRAINT
    )


def _commit_event_changes(db: Session, event: Event) -> Event:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _is_duplicate_event_code_error(exc):
            raise DuplicateEventCodeError("Event code already exists.") from exc
        raise
    db.refresh(event)
    return event


def create_event(db: Session, payload: EventCreate) -> Event:
    """Create a new event while enforcing unique event_code."""
    if event_repository.get_by_event_code(db, payload.event_code) is not None:
        raise DuplicateEventCodeError("Event code already exists.")

    event = event_repository.create(
        db,
        event_code=payload.event_code,
        name=payload.name,
        venue=payload.venue,
        category=payload.category,
        event_datetime=payload.event_datetime,
        ticket_price=payload.ticket_price,
        available_seats=payload.available_seats,
    )
    return _commit_event_changes(db, event)


def update_event(db: Session, event_id: int, payload: EventUpdate) -> Event:
    """Update an existing event while enforcing inventory and uniqueness rules."""
    event = event_repository.get_by_id(db, event_id)
    if event is None:
        raise EventNotFoundError("Event not found.")

    if payload.available_seats > event.available_seats:
        raise EventInventoryError(
            "Cannot increase available seats via update; use the add-seats endpoint."
        )

    existing_with_code = event_repository.get_by_event_code(db, payload.event_code)
    if existing_with_code is not None and existing_with_code.id != event_id:
        raise DuplicateEventCodeError("Event code already exists.")

    event.event_code = payload.event_code
    event.name = payload.name
    event.venue = payload.venue
    event.category = payload.category
    event.event_datetime = payload.event_datetime
    event.ticket_price = payload.ticket_price
    event.available_seats = payload.available_seats

    return _commit_event_changes(db, event)


def delete_event(db: Session, event_id: int) -> None:
    """Delete an event only when no booking history exists."""
    event = event_repository.get_by_id(db, event_id)
    if event is None:
        raise EventNotFoundError("Event not found.")

    if event_repository.has_bookings(db, event_id):
        raise EventHasBookingsError("Cannot delete event with existing booking history.")

    event_repository.delete(db, event)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _is_booking_fk_restrict_error(exc):
            raise EventHasBookingsError(
                "Cannot delete event with existing booking history."
            ) from exc
        raise


def add_seats(db: Session, event_id: int, payload: AddSeatsRequest) -> Event:
    """Atomically increment event available_seats using a PostgreSQL row lock."""
    event = event_repository.get_by_id_for_update(db, event_id)
    if event is None:
        db.rollback()
        raise EventNotFoundError("Event not found.")

    new_available_seats = event.available_seats + payload.seats_to_add
    if new_available_seats > POSTGRES_INT_MAX:
        db.rollback()
        raise EventInventoryError(
            "Resulting seat count exceeds maximum supported integer inventory."
        )

    event.available_seats = new_available_seats
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise

    db.refresh(event)
    return event


def list_upcoming_events(db: Session, filters: EventSearchFilters) -> list[Event]:
    """Return upcoming events filtered and ordered at the database level."""
    return event_repository.list_upcoming(db, filters, current_time=datetime.now(UTC))


def get_event_by_id(db: Session, event_id: int) -> Event:
    """Return a single event by ID or raise EventNotFoundError if absent."""
    event = event_repository.get_by_id(db, event_id)
    if event is None:
        raise EventNotFoundError("Event not found.")
    return event
