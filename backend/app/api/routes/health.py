from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    """Schema for the service health-check response."""

    status: str
    application: str


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return basic service health status for setup verification."""
    return HealthResponse(status="healthy", application="Eventra")
