from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import require_admin
from app.core.exceptions import (
    DuplicateEventCodeError,
    EventHasBookingsError,
    EventInventoryError,
    EventNotFoundError,
)
from app.database.session import get_db
from app.models.user import User
from app.schemas.events import EventCreate, EventResponse, EventUpdate
from app.services import event_service

router = APIRouter(prefix="/events", tags=["events"])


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
