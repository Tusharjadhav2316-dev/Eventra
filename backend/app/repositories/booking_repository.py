from datetime import datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.booking import Booking


def create(
    db: Session,
    *,
    user_id: int,
    event_id: int,
    tickets: int,
    unit_price: Decimal,
    total_price: Decimal,
    booking_datetime: datetime,
    status: str = "CONFIRMED",
) -> Booking:
    """Stage a new Booking row in the current database session."""
    booking = Booking(
        user_id=user_id,
        event_id=event_id,
        tickets=tickets,
        unit_price=unit_price,
        total_price=total_price,
        booking_datetime=booking_datetime,
        status=status,
    )
    db.add(booking)
    return booking


def list_by_user(db: Session, user_id: int) -> list[Booking]:
    """Fetch a user's bookings newest first with event summaries eager-loaded."""
    stmt = (
        select(Booking)
        .options(joinedload(Booking.event))
        .where(Booking.user_id == user_id)
        .order_by(Booking.booking_datetime.desc(), Booking.id.desc())
    )
    return list(db.scalars(stmt).all())


def get_by_id_for_update(db: Session, booking_id: int) -> Booking | None:
    """Fetch and row-lock a booking via SELECT ... FOR UPDATE without loading event."""
    return db.scalar(
        select(Booking)
        .where(Booking.id == booking_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
