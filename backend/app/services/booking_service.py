from datetime import UTC, datetime

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    EventAlreadyStartedError,
    EventNotFoundError,
    InsufficientSeatsError,
)
from app.models.booking import Booking
from app.repositories import booking_repository, event_repository
from app.schemas.bookings import BookingCreate


def create_booking(
    db: Session,
    *,
    user_id: int,
    event_id: int,
    payload: BookingCreate,
) -> Booking:
    """Atomically lock the target event, deduct seats, and create a CONFIRMED booking."""
    event = event_repository.get_by_id_for_update(db, event_id)
    if event is None:
        db.rollback()
        raise EventNotFoundError("Event not found.")

    now = datetime.now(UTC)
    if event.event_datetime <= now:
        db.rollback()
        raise EventAlreadyStartedError("Cannot book tickets for an event that has already started.")

    if event.available_seats < payload.tickets:
        db.rollback()
        raise InsufficientSeatsError("Insufficient seats available.")

    unit_price = event.ticket_price
    total_price = unit_price * payload.tickets
    event.available_seats -= payload.tickets

    booking = booking_repository.create(
        db,
        user_id=user_id,
        event_id=event.id,
        tickets=payload.tickets,
        unit_price=unit_price,
        total_price=total_price,
        booking_datetime=now,
        status="CONFIRMED",
    )

    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise

    db.refresh(booking)
    return booking
