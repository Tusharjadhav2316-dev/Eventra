from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, require_admin
from app.core.exceptions import (
    DuplicateEventCodeError,
    EventAlreadyStartedError,
    EventHasBookingsError,
    EventInventoryError,
    EventNotFoundError,
    InsufficientSeatsError,
)
from app.database.session import get_db
from app.models.user import User
from app.schemas.bookings import BookingCreate, BookingResponse
from app.schemas.events import (
    AddSeatsRequest,
    EventCreate,
    EventResponse,
    EventSearchFilters,
    EventUpdate,
)
from app.services import booking_service, event_service

router = APIRouter(prefix="/events", tags=["events"])


def _list_events_response(db: Session, filters: EventSearchFilters) -> list[EventResponse]:
    events = event_service.list_upcoming_events(db, filters)
    return [EventResponse.model_validate(event) for event in events]


@router.get(
    "",
    response_model=list[EventResponse],
    status_code=status.HTTP_200_OK,
)
def list_events(
    filters: Annotated[EventSearchFilters, Query()],
    db: Session = Depends(get_db),
) -> list[EventResponse]:
    """List upcoming events with optional search and filter parameters (public)."""
    return _list_events_response(db, filters)


@router.get(
    "/search",
    response_model=list[EventResponse],
    status_code=status.HTTP_200_OK,
)
def search_events(
    filters: Annotated[EventSearchFilters, Query()],
    db: Session = Depends(get_db),
) -> list[EventResponse]:
    """Search and filter upcoming events at the database level (public)."""
    return _list_events_response(db, filters)


@router.get(
    "/{event_id}",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def get_event_detail(
    event_id: int,
    db: Session = Depends(get_db),
) -> EventResponse:
    """Retrieve public details for a single event by ID."""
    try:
        event = event_service.get_event_by_id(db, event_id)
    except EventNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    return EventResponse.model_validate(event)


@router.post(
    "",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_event(
    payload: EventCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Create a new event (admin only)."""
    try:
        event = event_service.create_event(db, payload)
    except DuplicateEventCodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return EventResponse.model_validate(event)


@router.put(
    "/{event_id}",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def update_event(
    event_id: int,
    payload: EventUpdate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Update an existing event (admin only)."""
    try:
        event = event_service.update_event(db, event_id, payload)
    except EventNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except (DuplicateEventCodeError, EventInventoryError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return EventResponse.model_validate(event)


@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_event(
    event_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    """Delete an event if it has no booking history (admin only)."""
    try:
        event_service.delete_event(db, event_id)
    except EventNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except EventHasBookingsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{event_id}/seats",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def add_seats(
    event_id: int,
    payload: AddSeatsRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Add seats to an event atomically (admin only)."""
    try:
        event = event_service.add_seats(db, event_id, payload)
    except EventNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except EventInventoryError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return EventResponse.model_validate(event)


@router.post(
    "/{event_id}/book",
    response_model=BookingResponse,
    status_code=status.HTTP_201_CREATED,
)
def book_event(
    event_id: int,
    payload: BookingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingResponse:
    """Book tickets for an upcoming event atomically."""
    try:
        booking = booking_service.create_booking(
            db,
            user_id=current_user.id,
            event_id=event_id,
            payload=payload,
        )
    except EventNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except (EventAlreadyStartedError, InsufficientSeatsError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return BookingResponse.model_validate(booking)
