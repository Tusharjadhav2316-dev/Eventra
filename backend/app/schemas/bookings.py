from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, StrictInt


class BookingCreate(BaseModel):
    """Input payload for booking tickets to an event."""

    model_config = ConfigDict(extra="forbid")

    tickets: StrictInt = Field(ge=1, le=2_147_483_647)


class BookingResponse(BaseModel):
    """Serialized booking representation returned by Booking endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    tickets: int
    unit_price: Decimal
    total_price: Decimal
    booking_datetime: datetime
    status: str


class BookingEventSummary(BaseModel):
    """Compact event summary nested inside booking history responses."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_code: str
    name: str
    venue: str
    category: str
    event_datetime: datetime


class BookingHistoryResponse(BookingResponse):
    """Serialized booking history entry including event summary details."""

    event: BookingEventSummary
