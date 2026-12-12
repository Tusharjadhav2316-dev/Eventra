class DuplicateEmailError(Exception):
    """Raised when attempting to register an email address that already exists."""


class InvalidCredentialsError(Exception):
    """Raised when login credentials cannot be verified."""


class InvalidJWTConfigurationError(RuntimeError):
    """Raised when JWT signing configuration is missing, weak, or invalid."""


class InvalidTokenError(Exception):
    """Raised when an access token fails signature, expiration, or claim validation."""
