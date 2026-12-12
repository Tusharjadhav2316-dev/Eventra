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
    model_validator,
)


def _normalize_utc_datetime(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("Datetime must include a timezone offset.")
    return value.astimezone(UTC)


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
        utc_value = _normalize_utc_datetime(value)
        if utc_value <= datetime.now(UTC):
            raise ValueError("event_datetime must be in the future.")
        return utc_value


class EventCreate(EventBase):
    """Input payload for creating a new event."""


class EventUpdate(EventBase):
    """Full-replacement input payload for updating an existing event."""


class AddSeatsRequest(BaseModel):
    """Input payload for adding seats to an existing event."""

    seats_to_add: StrictInt = Field(ge=1, le=2_147_483_647)


class EventSearchFilters(BaseModel):
    """Validated query parameters for public upcoming event discovery and search."""

    name: str | None = None
    venue: str | None = None
    category: str | None = None
    start_date: datetime | None = None
    end_date: datetime | None = None
    min_price: Decimal | None = Field(default=None, ge=Decimal("0"))
    max_price: Decimal | None = Field(default=None, ge=Decimal("0"))
    limit: int = Field(default=20, ge=1, le=100)
    offset: int = Field(default=0, ge=0)

    @field_validator("start_date", "end_date")
    @classmethod
    def _normalize_optional_utc(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return _normalize_utc_datetime(value)

    @model_validator(mode="after")
    def _validate_ranges(self) -> "EventSearchFilters":
        if (
            self.min_price is not None
            and self.max_price is not None
            and self.min_price > self.max_price
        ):
            raise ValueError("min_price cannot exceed max_price.")
        if (
            self.start_date is not None
            and self.end_date is not None
            and self.start_date > self.end_date
        ):
            raise ValueError("start_date cannot exceed end_date.")
        return self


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
