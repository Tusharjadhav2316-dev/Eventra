from datetime import datetime
from decimal import Decimal

from sqlalchemy.orm import Session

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
