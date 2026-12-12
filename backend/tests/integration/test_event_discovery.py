from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.event import Event


def _seed_event(
    db_session: Session,
    *,
    event_code: str,
    name: str,
    venue: str,
    category: str,
    days_offset: int,
    ticket_price: Decimal,
    available_seats: int = 50,
    hours_offset: int = 0,
) -> Event:
    event = Event(
        event_code=event_code,
        name=name,
        venue=venue,
        category=category,
        event_datetime=datetime.now(UTC) + timedelta(days=days_offset, hours=hours_offset),
        ticket_price=ticket_price,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


@pytest.mark.parametrize("endpoint", ["/api/events", "/api/events/search"])
def test_anonymous_user_receives_empty_list_when_no_events_exist(
    db_client: TestClient,
    endpoint: str,
) -> None:
    """Both public listing endpoints return 200 and [] when no upcoming events exist."""
    response = db_client.get(endpoint)

    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.parametrize("endpoint", ["/api/events", "/api/events/search"])
def test_listing_returns_only_upcoming_events_in_deterministic_order(
    db_client: TestClient,
    db_session: Session,
    endpoint: str,
) -> None:
    """Past events are excluded; upcoming events are ordered chronologically then by id."""
    _seed_event(
        db_session,
        event_code="EVT-PAST-01",
        name="Past Event",
        venue="Old Hall",
        category="Tech",
        days_offset=-2,
        ticket_price=Decimal("100.00"),
    )
    later = _seed_event(
        db_session,
        event_code="EVT-LATER-01",
        name="Later Event",
        venue="Hall B",
        category="Tech",
        days_offset=20,
        ticket_price=Decimal("200.00"),
    )
    sooner = _seed_event(
        db_session,
        event_code="EVT-SOONER-01",
        name="Sooner Event",
        venue="Hall A",
        category="Tech",
        days_offset=5,
        ticket_price=Decimal("150.00"),
    )

    response = db_client.get(endpoint)

    assert response.status_code == 200
    codes = [item["event_code"] for item in response.json()]
    assert codes == [sooner.event_code, later.event_code]


@pytest.mark.parametrize("endpoint", ["/api/events", "/api/events/search"])
def test_search_by_name_venue_and_category(
    db_client: TestClient,
    db_session: Session,
    endpoint: str,
) -> None:
    """Name and venue match partially; category matches case-insensitively."""
    match = _seed_event(
        db_session,
        event_code="EVT-MATCH-01",
        name="Eventra Python Craft Summit",
        venue="Bengaluru Convention Center",
        category="Technology",
        days_offset=10,
        ticket_price=Decimal("999.00"),
    )
    _seed_event(
        db_session,
        event_code="EVT-OTHER-01",
        name="Jazz Night Live",
        venue="Mumbai Opera House",
        category="Music",
        days_offset=10,
        ticket_price=Decimal("999.00"),
    )
    _seed_event(
        db_session,
        event_code="EVT-PAST-MATCH",
        name="Eventra Python Craft Summit Past",
        venue="Bengaluru Convention Center",
        category="Technology",
        days_offset=-1,
        ticket_price=Decimal("999.00"),
    )

    by_name = db_client.get(endpoint, params={"name": "python craft"})
    assert by_name.status_code == 200
    assert [e["event_code"] for e in by_name.json()] == [match.event_code]

    by_venue = db_client.get(endpoint, params={"venue": "convention"})
    assert by_venue.status_code == 200
    assert [e["event_code"] for e in by_venue.json()] == [match.event_code]

    by_category = db_client.get(endpoint, params={"category": "technology"})
    assert by_category.status_code == 200
    assert [e["event_code"] for e in by_category.json()] == [match.event_code]


@pytest.mark.parametrize("endpoint", ["/api/events", "/api/events/search"])
def test_search_by_date_range_and_price_range(
    db_client: TestClient,
    db_session: Session,
    endpoint: str,
) -> None:
    """Date range (UTC-normalized) and min/max price filters return inclusive matches."""
    cheap_early = _seed_event(
        db_session,
        event_code="EVT-RANGE-1",
        name="Early Workshop",
        venue="Room 1",
        category="Tech",
        days_offset=5,
        ticket_price=Decimal("300.00"),
    )
    target = _seed_event(
        db_session,
        event_code="EVT-RANGE-2",
        name="Mid Conference",
        venue="Room 2",
        category="Tech",
        days_offset=15,
        ticket_price=Decimal("800.00"),
    )
    expensive_late = _seed_event(
        db_session,
        event_code="EVT-RANGE-3",
        name="Late Gala",
        venue="Room 3",
        category="Tech",
        days_offset=30,
        ticket_price=Decimal("2000.00"),
    )

    start_iso = (datetime.now(UTC) + timedelta(days=10)).isoformat()
    end_iso = (datetime.now(UTC) + timedelta(days=20)).isoformat()
    by_date = db_client.get(
        endpoint,
        params={"start_date": start_iso, "end_date": end_iso},
    )
    assert by_date.status_code == 200
    assert [e["event_code"] for e in by_date.json()] == [target.event_code]

    by_min_price = db_client.get(endpoint, params={"min_price": "800.00"})
    assert by_min_price.status_code == 200
    assert [e["event_code"] for e in by_min_price.json()] == [
        target.event_code,
        expensive_late.event_code,
    ]

    by_max_price = db_client.get(endpoint, params={"max_price": "800.00"})
    assert by_max_price.status_code == 200
    assert [e["event_code"] for e in by_max_price.json()] == [
        cheap_early.event_code,
        target.event_code,
    ]


def test_combined_filters_and_pagination(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Multiple filters and limit/offset pagination compose cleanly in SQL."""
    _seed_event(
        db_session,
        event_code="EVT-COMB-1",
        name="AI Summit Day 1",
        venue="Bengaluru Arena",
        category="Technology",
        days_offset=10,
        ticket_price=Decimal("500.00"),
    )
    second = _seed_event(
        db_session,
        event_code="EVT-COMB-2",
        name="AI Summit Day 2",
        venue="Bengaluru Arena",
        category="Technology",
        days_offset=12,
        ticket_price=Decimal("600.00"),
    )
    _seed_event(
        db_session,
        event_code="EVT-COMB-3",
        name="AI Summit VIP",
        venue="Bengaluru Arena",
        category="Technology",
        days_offset=14,
        ticket_price=Decimal("2500.00"),
    )

    response = db_client.get(
        "/api/events/search",
        params={
            "name": "summit",
            "venue": "bengaluru",
            "category": "TECHNOLOGY",
            "min_price": "400.00",
            "max_price": "1000.00",
            "start_date": (datetime.now(UTC) + timedelta(days=9)).isoformat(),
            "end_date": (datetime.now(UTC) + timedelta(days=15)).isoformat(),
            "limit": 1,
            "offset": 1,
        },
    )

    assert response.status_code == 200
    assert [e["event_code"] for e in response.json()] == [second.event_code]


@pytest.mark.parametrize("endpoint", ["/api/events", "/api/events/search"])
@pytest.mark.parametrize(
    "invalid_params",
    [
        {"min_price": "500.00", "max_price": "100.00"},
        {"min_price": "-1.00"},
        {"max_price": "-5.00"},
        {
            "start_date": (datetime.now(UTC) + timedelta(days=20)).isoformat(),
            "end_date": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
        },
        {"start_date": "2027-01-10T10:00:00"},
        {"limit": 0},
        {"limit": 101},
        {"offset": -1},
    ],
)
def test_invalid_filter_ranges_and_values_return_422(
    db_client: TestClient,
    endpoint: str,
    invalid_params: dict[str, object],
) -> None:
    """Invalid price/date ranges, negative prices, naive dates, and bad pagination return 422."""
    response = db_client.get(endpoint, params=invalid_params)
    assert response.status_code == 422
