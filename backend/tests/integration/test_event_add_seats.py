import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.event import Event
from app.models.user import User


def _create_user_and_token(
    db_client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: str,
) -> str:
    password = "StrongPassword123!"
    user = User(
        name=f"{role.title()} User",
        email=email,
        hashed_password=hash_password(password),
        role=role,
    )
    db_session.add(user)
    db_session.commit()

    resp = db_client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def _seed_event(
    db_session: Session,
    *,
    event_code: str = "EVT-SEAT-01",
    available_seats: int = 25,
    ticket_price: Decimal = Decimal("799.00"),
) -> Event:
    event = Event(
        event_code=event_code,
        name="Seat Expansion Concert",
        venue="Main Arena",
        category="Music",
        event_datetime=datetime.now(UTC) + timedelta(days=15),
        ticket_price=ticket_price,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def test_admin_can_add_seats_and_preserve_other_fields(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Admin adds seats atomically without modifying price, code, or other fields."""
    admin_token = _create_user_and_token(
        db_client, db_session, email="seataddadmin@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=25, ticket_price=Decimal("799.00"))
    original_dt = event.event_datetime

    response = db_client.post(
        f"/api/events/{event.id}/seats",
        json={"seats_to_add": 50},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == event.id
    assert data["available_seats"] == 75
    assert data["ticket_price"] == "799.00"
    assert data["event_code"] == "EVT-SEAT-01"
    assert data["name"] == "Seat Expansion Concert"

    db_session.refresh(event)
    assert event.available_seats == 75
    assert event.ticket_price == Decimal("799.00")
    assert event.event_datetime == original_dt


def test_customer_cannot_add_seats_returns_403(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Authenticated customer receives 403 Forbidden and seats stay unchanged."""
    customer_token = _create_user_and_token(
        db_client, db_session, email="seatcust@example.com", role="customer"
    )
    event = _seed_event(db_session, available_seats=20)

    response = db_client.post(
        f"/api/events/{event.id}/seats",
        json={"seats_to_add": 10},
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 403
    db_session.refresh(event)
    assert event.available_seats == 20


def test_unauthenticated_and_invalid_token_add_seats_returns_401(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Missing or invalid Bearer token returns 401 Unauthorized."""
    event = _seed_event(db_session, available_seats=20)

    missing = db_client.post(
        f"/api/events/{event.id}/seats",
        json={"seats_to_add": 10},
    )
    invalid = db_client.post(
        f"/api/events/{event.id}/seats",
        json={"seats_to_add": 10},
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )

    assert missing.status_code == 401
    assert missing.headers.get("www-authenticate") == "Bearer"
    assert invalid.status_code == 401
    assert invalid.headers.get("www-authenticate") == "Bearer"


def test_add_seats_nonexistent_event_returns_404(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Adding seats to a nonexistent event returns 404 Not Found."""
    admin_token = _create_user_and_token(
        db_client, db_session, email="seat404@example.com", role="admin"
    )

    response = db_client.post(
        "/api/events/999999/seats",
        json={"seats_to_add": 10},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.parametrize(
    "invalid_quantity",
    [0, -1, -50, 1.5, True, False, "10"],
)
def test_add_seats_rejects_invalid_quantities_with_422(
    db_client: TestClient,
    db_session: Session,
    invalid_quantity: object,
) -> None:
    """Zero, negative, float, boolean, or string quantities return 422."""
    admin_token = _create_user_and_token(
        db_client, db_session, email="seatval@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=30)

    response = db_client.post(
        f"/api/events/{event.id}/seats",
        json={"seats_to_add": invalid_quantity},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422
    db_session.refresh(event)
    assert event.available_seats == 30


def test_add_seats_rejects_integer_overflow(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Adding seats that would exceed PostgreSQL 32-bit integer max is rejected."""
    admin_token = _create_user_and_token(
        db_client, db_session, email="seatoverflow@example.com", role="admin"
    )
    event = _seed_event(db_session, available_seats=2_147_483_640)

    response = db_client.post(
        f"/api/events/{event.id}/seats",
        json={"seats_to_add": 100},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 409
    db_session.refresh(event)
    assert event.available_seats == 2_147_483_640


def test_add_seats_rolls_back_on_database_commit_failure(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Database failure during commit rolls back without leaving partial inventory."""
    from app.schemas.events import AddSeatsRequest
    from app.services import event_service

    event = _seed_event(db_session, event_code="EVT-ROLLBACK-01", available_seats=40)
    event_id = event.id

    def _failing_commit() -> None:
        raise SQLAlchemyError("Simulated commit failure")

    monkeypatch.setattr(db_session, "commit", _failing_commit)

    with pytest.raises(SQLAlchemyError):
        event_service.add_seats(db_session, event_id, AddSeatsRequest(seats_to_add=25))

    db_session.expire_all()
    persisted = db_session.get(Event, event_id)
    assert persisted is not None
    assert persisted.available_seats == 40


def test_concurrent_add_seats_uses_row_locking_without_lost_updates(
    test_engine: Engine,
) -> None:
    """Two concurrent seat additions on independent PostgreSQL sessions preserve all seats."""
    from app.schemas.events import AddSeatsRequest
    from app.services import event_service

    with Session(bind=test_engine) as setup_session:
        event = Event(
            event_code="EVT-CONC-SEATS-01",
            name="Concurrent Seat Test",
            venue="Main Hall",
            category="Tech",
            event_datetime=datetime.now(UTC) + timedelta(days=10),
            ticket_price=Decimal("100.00"),
            available_seats=50,
        )
        setup_session.add(event)
        setup_session.commit()
        event_id = event.id

    barrier = threading.Barrier(2)

    def _worker(seats_to_add: int) -> int:
        with Session(bind=test_engine) as worker_session:
            barrier.wait(timeout=5)
            updated = event_service.add_seats(
                worker_session,
                event_id,
                AddSeatsRequest(seats_to_add=seats_to_add),
            )
            return updated.available_seats

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_worker, 25)
            f2 = pool.submit(_worker, 30)
            results = sorted([f1.result(timeout=10), f2.result(timeout=10)])

        with Session(bind=test_engine) as verify_session:
            final_event = verify_session.get(Event, event_id)
            assert final_event is not None
            assert final_event.available_seats == 105
            assert results in ([75, 105], [80, 105])
    finally:
        with Session(bind=test_engine) as cleanup_session:
            target = cleanup_session.get(Event, event_id)
            if target is not None:
                cleanup_session.delete(target)
                cleanup_session.commit()
