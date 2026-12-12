from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.event import Event


def _seed_event(
    db_session: Session,
    *,
    event_code: str = "EVT-DET-01",
    days_offset: int = 10,
    available_seats: int = 40,
    ticket_price: Decimal = Decimal("799.50"),
) -> Event:
    event = Event(
        event_code=event_code,
        name="Detailed Craft Conference",
        venue="Bengaluru Convention Center",
        category="Technology",
        event_datetime=datetime.now(UTC) + timedelta(days=days_offset),
        ticket_price=ticket_price,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def test_public_can_fetch_upcoming_event_detail_independently(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Unauthenticated GET /api/events/{event_id} returns 200 and full EventResponse."""
    event = _seed_event(db_session, event_code="EVT-DET-UP")

    response = db_client.get(f"/api/events/{event.id}")

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == event.id
    assert data["event_code"] == "EVT-DET-UP"
    assert data["name"] == "Detailed Craft Conference"
    assert data["venue"] == "Bengaluru Convention Center"
    assert data["category"] == "Technology"
    assert data["ticket_price"] == "799.50"
    assert data["available_seats"] == 40
    assert datetime.fromisoformat(data["event_datetime"]).tzinfo is not None
    assert datetime.fromisoformat(data["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(data["updated_at"]).tzinfo is not None


def test_public_event_detail_returns_past_event_without_altering_upcoming_list(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Direct event detail returns past events (200) while GET /api/events still excludes them."""
    past = _seed_event(db_session, event_code="EVT-DET-PAST", days_offset=-3, available_seats=12)

    detail_resp = db_client.get(f"/api/events/{past.id}")
    list_resp = db_client.get("/api/events")

    assert detail_resp.status_code == 200
    assert detail_resp.json()["id"] == past.id
    assert detail_resp.json()["available_seats"] == 12
    assert list_resp.status_code == 200
    assert list_resp.json() == []


def test_event_detail_missing_id_returns_404_with_standard_message(
    db_client: TestClient,
) -> None:
    """Nonexistent event ID returns 404 Not Found with 'Event not found.'."""
    response = db_client.get("/api/events/999999")

    assert response.status_code == 404
    assert response.json()["detail"] == "Event not found."


def test_events_search_route_is_not_captured_by_event_detail_route(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Static /api/events/search continues working and is never parsed as event_id."""
    event = _seed_event(db_session, event_code="EVT-DET-SRCH")

    response = db_client.get("/api/events/search", params={"name": "Detailed"})

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [event.id]


def test_event_detail_rejects_non_integer_event_id_with_422(
    db_client: TestClient,
) -> None:
    """Invalid non-integer event_id follows FastAPI validation conventions (422)."""
    response = db_client.get("/api/events/not-an-integer")

    assert response.status_code == 422
