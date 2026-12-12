class DuplicateEmailError(Exception):
    """Raised when attempting to register an email address that already exists."""


class InvalidCredentialsError(Exception):
    """Raised when login credentials cannot be verified."""


class InvalidJWTConfigurationError(RuntimeError):
    """Raised when JWT signing configuration is missing, weak, or invalid."""


class InvalidTokenError(Exception):
    """Raised when an access token fails signature, expiration, or claim validation."""


class DuplicateEventCodeError(Exception):
    """Raised when attempting to persist an event with an existing event_code."""


class EventNotFoundError(Exception):
    """Raised when a requested event does not exist."""


class EventInventoryError(Exception):
    """Raised when an event inventory update violates seat-management rules."""


class EventHasBookingsError(Exception):
    """Raised when attempting to delete an event that has booking history."""


class EventAlreadyStartedError(Exception):
    """Raised when attempting to book an event that has already started."""


class InsufficientSeatsError(Exception):
    """Raised when requested tickets exceed available event seats."""


class BookingNotFoundError(Exception):
    """Raised when a requested booking does not exist."""


class BookingOwnershipError(Exception):
    """Raised when a caller attempts to cancel another user's booking."""


class BookingAlreadyCancelledError(Exception):
    """Raised when attempting to cancel a booking that is already cancelled."""
