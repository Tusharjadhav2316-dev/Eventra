from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictInt,
    StringConstraints,
    field_validator,
)


class EventBase(BaseModel):
    """Shared validated fields for creating and updating events."""

    event_code: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=50),
    ]
    name: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=200),
    ]
    venue: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=200),
    ]
    category: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
    ]
    event_datetime: datetime
    ticket_price: Decimal = Field(
        ge=Decimal("0"),
        max_digits=10,
        decimal_places=2,
        allow_inf_nan=False,
    )
    available_seats: StrictInt = Field(ge=0)

    @field_validator("ticket_price", mode="before")
    @classmethod
    def _reject_boolean_price(cls, value: object) -> object:
        if isinstance(value, bool):
            raise ValueError("ticket_price must be a valid decimal number.")
        return value

    @field_validator("event_datetime")
    @classmethod
    def _require_future_utc_datetime(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("event_datetime must include a timezone offset.")
        utc_value = value.astimezone(UTC)
        if utc_value <= datetime.now(UTC):
            raise ValueError("event_datetime must be in the future.")
        return utc_value


class EventCreate(EventBase):
    """Input payload for creating a new event."""


class EventUpdate(EventBase):
    """Full-replacement input payload for updating an existing event."""


class EventResponse(BaseModel):
    """Serialized event representation returned by Event endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_code: str
    name: str
    venue: str
    category: str
    event_datetime: datetime
    ticket_price: Decimal
    available_seats: int
    created_at: datetime
    updated_at: datetime
