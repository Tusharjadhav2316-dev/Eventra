from datetime import UTC, datetime

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    BookingAlreadyCancelledError,
    BookingNotFoundError,
    BookingOwnershipError,
    EventAlreadyStartedError,
    EventNotFoundError,
    InsufficientSeatsError,
)
from app.models.booking import Booking
from app.repositories import booking_repository, event_repository
from app.schemas.bookings import BookingCreate


def _commit_and_refresh_booking(db: Session, booking: Booking) -> Booking:
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise

    db.refresh(booking)
    return booking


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

    return _commit_and_refresh_booking(db, booking)


def list_user_bookings(db: Session, *, user_id: int) -> list[Booking]:
    """Return all bookings for the authenticated user ordered newest first."""
    return booking_repository.list_by_user(db, user_id)


def cancel_booking(db: Session, *, booking_id: int, user_id: int) -> Booking:
    """Atomically cancel a CONFIRMED booking and restore seats under row locks."""
    booking = booking_repository.get_by_id_for_update(db, booking_id)
    if booking is None:
        db.rollback()
        raise BookingNotFoundError("Booking not found.")

    if booking.user_id != user_id:
        db.rollback()
        raise BookingOwnershipError("You are not authorized to cancel this booking.")

    if booking.status != "CONFIRMED":
        db.rollback()
        raise BookingAlreadyCancelledError("Booking is already cancelled.")

    event = event_repository.get_by_id_for_update(db, booking.event_id)
    if event is None:
        db.rollback()
        raise EventNotFoundError("Event not found.")

    if event.event_datetime <= datetime.now(UTC):
        db.rollback()
        raise EventAlreadyStartedError("Event has already started.")

    event.available_seats += booking.tickets
    booking.status = "CANCELLED"

    return _commit_and_refresh_booking(db, booking)
