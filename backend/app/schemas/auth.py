from datetime import datetime
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
)


def _strip_string(value: object) -> object:
    if isinstance(value, str):
        return value.strip()
    return value


def _lowercase_email(value: EmailStr) -> str:
    return str(value).lower()


NormalizedEmail = Annotated[
    EmailStr,
    BeforeValidator(_strip_string),
    AfterValidator(_lowercase_email),
]


class RegisterRequest(BaseModel):
    """Input payload for customer account registration."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    email: NormalizedEmail
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def _reject_blank_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Password must not be blank.")
        return value


class LoginRequest(BaseModel):
    """Input payload for user authentication."""

    email: NormalizedEmail
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    """JWT bearer token returned upon successful login."""

    access_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    """Public user representation omitting sensitive credential fields."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: str
    created_at: datetime
