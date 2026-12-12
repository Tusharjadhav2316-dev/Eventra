class DuplicateEmailError(Exception):
    """Raised when attempting to register an email address that already exists."""


class InvalidCredentialsError(Exception):
    """Raised when login credentials cannot be verified."""


class InvalidJWTConfigurationError(RuntimeError):
    """Raised when JWT signing configuration is missing, weak, or invalid."""
