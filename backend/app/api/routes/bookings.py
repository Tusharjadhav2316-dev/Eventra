from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.exceptions import (
    BookingAlreadyCancelledError,
    BookingNotFoundError,
    BookingOwnershipError,
    EventAlreadyStartedError,
    EventNotFoundError,
)
from app.database.session import get_db
from app.models.user import User
from app.schemas.bookings import BookingHistoryResponse, BookingResponse
from app.services import booking_service

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.get(
    "/me",
    response_model=list[BookingHistoryResponse],
    status_code=status.HTTP_200_OK,
)
def get_my_bookings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BookingHistoryResponse]:
    """Return booking history belonging to the authenticated user."""
    bookings = booking_service.list_user_bookings(db, user_id=current_user.id)
    return [BookingHistoryResponse.model_validate(booking) for booking in bookings]


@router.post(
    "/{booking_id}/cancel",
    response_model=BookingResponse,
    status_code=status.HTTP_200_OK,
)
def cancel_booking(
    booking_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BookingResponse:
    """Cancel an owned confirmed booking before event start and restore seats atomically."""
    try:
        booking = booking_service.cancel_booking(
            db,
            booking_id=booking_id,
            user_id=current_user.id,
        )
    except (BookingNotFoundError, EventNotFoundError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except BookingOwnershipError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    except (BookingAlreadyCancelledError, EventAlreadyStartedError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return BookingResponse.model_validate(booking)
