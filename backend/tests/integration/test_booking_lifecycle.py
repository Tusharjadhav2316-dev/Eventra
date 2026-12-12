from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User


def _register_and_login_customer(
    db_client: TestClient,
    *,
    name: str,
    email: str,
    password: str = "StrongPassword123!",
) -> tuple[dict[str, object], str]:
    reg_resp = db_client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert reg_resp.status_code == 201
    login_resp = db_client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200
    return reg_resp.json(), login_resp.json()["access_token"]


def _create_admin_and_login(
    db_client: TestClient,
    db_session: Session,
    *,
    email: str,
) -> str:
    password = "StrongPassword123!"
    admin = User(
        name="Admin User",
        email=email,
        hashed_password=hash_password(password),
        role="admin",
    )
    db_session.add(admin)
    db_session.commit()

    login_resp = db_client.post("/api/auth/login", json={"email": email, "password": password})
    assert login_resp.status_code == 200
    return login_resp.json()["access_token"]


def _admin_create_event(
    db_client: TestClient,
    *,
    admin_token: str,
    event_code: str,
    ticket_price: str = "499.95",
    available_seats: int = 10,
    days_offset: int = 10,
) -> dict[str, object]:
    resp = db_client.post(
        "/api/events",
        json={
            "event_code": event_code,
            "name": f"Eventra {event_code}",
            "venue": "Bengaluru Convention Center",
            "category": "Technology",
            "event_datetime": (datetime.now(UTC) + timedelta(days=days_offset)).isoformat(),
            "ticket_price": ticket_price,
            "available_seats": available_seats,
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resp.status_code == 201
    return resp.json()


def test_e2e_complete_customer_booking_and_cancellation_lifecycle(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Scenario A: Register, login, discover, book, inspect history, cancel, and rebook."""
    admin_token = _create_admin_and_login(db_client, db_session, email="e2eadmin1@example.com")
    created_event = _admin_create_event(
        db_client,
        admin_token=admin_token,
        event_code="EVT-E2E-LIFE-1",
        ticket_price="499.95",
        available_seats=5,
    )
    event_id = int(created_event["id"])

    customer, token = _register_and_login_customer(
        db_client, name="Aarav Customer", email="e2elife1@example.com"
    )
    customer_id = int(customer["id"])

    events_resp = db_client.get("/api/events")
    assert events_resp.status_code == 200
    matching = [e for e in events_resp.json() if e["id"] == event_id]
    assert len(matching) == 1
    assert matching[0]["available_seats"] == 5

    book_resp = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert book_resp.status_code == 201
    booking_data = book_resp.json()
    booking_id = int(booking_data["id"])
    assert booking_data["status"] == "CONFIRMED"
    assert booking_data["tickets"] == 3
    assert booking_data["unit_price"] == "499.95"
    assert booking_data["total_price"] == "1499.85"
    original_booking_dt = booking_data["booking_datetime"]

    after_book_events = db_client.get("/api/events").json()
    assert next(e for e in after_book_events if e["id"] == event_id)["available_seats"] == 2

    history_resp = db_client.get("/api/bookings/me", headers={"Authorization": f"Bearer {token}"})
    assert history_resp.status_code == 200
    history = history_resp.json()
    assert len(history) == 1
    assert history[0]["id"] == booking_id
    assert history[0]["user_id"] == customer_id
    assert history[0]["status"] == "CONFIRMED"
    assert history[0]["unit_price"] == "499.95"
    assert history[0]["total_price"] == "1499.85"
    assert history[0]["event"]["event_code"] == "EVT-E2E-LIFE-1"
    assert history[0]["event"]["venue"] == "Bengaluru Convention Center"

    cancel_resp = db_client.post(
        f"/api/bookings/{booking_id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "CANCELLED"

    after_cancel_history = db_client.get(
        "/api/bookings/me", headers={"Authorization": f"Bearer {token}"}
    ).json()
    assert len(after_cancel_history) == 1
    assert after_cancel_history[0]["status"] == "CANCELLED"
    assert after_cancel_history[0]["tickets"] == 3
    assert after_cancel_history[0]["unit_price"] == "499.95"
    assert after_cancel_history[0]["total_price"] == "1499.85"
    assert after_cancel_history[0]["booking_datetime"] == original_booking_dt

    after_cancel_events = db_client.get("/api/events").json()
    assert next(e for e in after_cancel_events if e["id"] == event_id)["available_seats"] == 5

    rebook_resp = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 4},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert rebook_resp.status_code == 201
    after_rebook_events = db_client.get("/api/events").json()
    assert next(e for e in after_rebook_events if e["id"] == event_id)["available_seats"] == 1


def test_e2e_booking_history_isolation_and_cancelled_visibility(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Scenario B: Users and admins see only own bookings; cancelled visible; ?user_id ignored."""
    admin_token = _create_admin_and_login(db_client, db_session, email="e2eadmin2@example.com")
    event = _admin_create_event(
        db_client, admin_token=admin_token, event_code="EVT-E2E-ISO", available_seats=10
    )
    event_id = int(event["id"])

    _, token_a = _register_and_login_customer(
        db_client, name="Cust A", email="e2ecusta@example.com"
    )
    cust_b, token_b = _register_and_login_customer(
        db_client, name="Cust B", email="e2ecustb@example.com"
    )

    book_a = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 2},
        headers={"Authorization": f"Bearer {token_a}"},
    ).json()
    book_b = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {token_b}"},
    ).json()
    assert (
        db_client.post(
            f"/api/bookings/{book_a['id']}/cancel",
            headers={"Authorization": f"Bearer {token_a}"},
        ).status_code
        == 200
    )

    hist_a = db_client.get(
        f"/api/bookings/me?user_id={cust_b['id']}",
        headers={"Authorization": f"Bearer {token_a}"},
    ).json()
    hist_b = db_client.get(
        "/api/bookings/me", headers={"Authorization": f"Bearer {token_b}"}
    ).json()
    hist_admin = db_client.get(
        "/api/bookings/me", headers={"Authorization": f"Bearer {admin_token}"}
    ).json()

    assert [(item["id"], item["status"]) for item in hist_a] == [(book_a["id"], "CANCELLED")]
    assert [(item["id"], item["status"]) for item in hist_b] == [(book_b["id"], "CONFIRMED")]
    assert hist_admin == []


def test_e2e_ownership_and_cancellation_protection(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Scenario C: Another customer and admin get 403; target booking and seats stay intact."""
    admin_token = _create_admin_and_login(db_client, db_session, email="e2eadmin3@example.com")
    event = _admin_create_event(
        db_client, admin_token=admin_token, event_code="EVT-E2E-OWN", available_seats=8
    )
    event_id = int(event["id"])

    _, token_a = _register_and_login_customer(db_client, name="Cust A", email="e2eowna@example.com")
    _, token_b = _register_and_login_customer(db_client, name="Cust B", email="e2eownb@example.com")

    book_b = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {token_b}"},
    ).json()

    for caller_token in (token_a, admin_token):
        resp = db_client.post(
            f"/api/bookings/{book_b['id']}/cancel",
            headers={"Authorization": f"Bearer {caller_token}"},
        )
        assert resp.status_code == 403

    hist_b = db_client.get(
        "/api/bookings/me", headers={"Authorization": f"Bearer {token_b}"}
    ).json()
    assert hist_b[0]["status"] == "CONFIRMED"
    events = db_client.get("/api/events").json()
    assert next(e for e in events if e["id"] == event_id)["available_seats"] == 5


def test_e2e_seat_restoration_and_reuse(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Scenario D: Freed seats from cancellation can be booked accurately by subsequent buyers."""
    admin_token = _create_admin_and_login(db_client, db_session, email="e2eadmin4@example.com")
    event = _admin_create_event(
        db_client, admin_token=admin_token, event_code="EVT-E2E-REUSE", available_seats=6
    )
    event_id = int(event["id"])

    _, token_a = _register_and_login_customer(
        db_client, name="Cust A", email="e2ereusea@example.com"
    )
    _, token_b = _register_and_login_customer(
        db_client, name="Cust B", email="e2ereuseb@example.com"
    )

    first = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 5},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert first.status_code == 201

    blocked = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert blocked.status_code == 409

    cancel = db_client.post(
        f"/api/bookings/{first.json()['id']}/cancel",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert cancel.status_code == 200
    assert (
        next(e for e in db_client.get("/api/events").json() if e["id"] == event_id)[
            "available_seats"
        ]
        == 6
    )

    reused_b = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 3},
        headers={"Authorization": f"Bearer {token_b}"},
    )
    reused_a = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 2},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert reused_b.status_code == 201
    assert reused_a.status_code == 201
    assert (
        next(e for e in db_client.get("/api/events").json() if e["id"] == event_id)[
            "available_seats"
        ]
        == 1
    )


def test_e2e_price_snapshot_integrity_across_history_and_cancellation(
    db_client: TestClient,
    db_session: Session,
) -> None:
    """Scenario E: Event price updates do not mutate booking snapshots before or after cancel."""
    admin_token = _create_admin_and_login(db_client, db_session, email="e2eadmin5@example.com")
    event = _admin_create_event(
        db_client,
        admin_token=admin_token,
        event_code="EVT-E2E-PRICE",
        ticket_price="500.00",
        available_seats=10,
    )
    event_id = int(event["id"])

    _, token = _register_and_login_customer(
        db_client, name="Price Customer", email="e2eprice@example.com"
    )
    book_resp = db_client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": 2},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert book_resp.status_code == 201
    booking_id = int(book_resp.json()["id"])

    upd_resp = db_client.put(
        f"/api/events/{event_id}",
        json={
            "event_code": event["event_code"],
            "name": event["name"],
            "venue": event["venue"],
            "category": event["category"],
            "event_datetime": event["event_datetime"],
            "ticket_price": "950.00",
            "available_seats": 8,
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert upd_resp.status_code == 200

    history = db_client.get("/api/bookings/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert history[0]["unit_price"] == "500.00"
    assert history[0]["total_price"] == "1000.00"

    cancel_resp = db_client.post(
        f"/api/bookings/{booking_id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["unit_price"] == "500.00"
    assert cancel_resp.json()["total_price"] == "1000.00"

    after_cancel_history = db_client.get(
        "/api/bookings/me", headers={"Authorization": f"Bearer {token}"}
    ).json()
    assert after_cancel_history[0]["unit_price"] == "500.00"
    assert after_cancel_history[0]["total_price"] == "1000.00"


def test_e2e_business_rule_boundaries_and_empty_history(
    db_client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Scenario F: Empty history, overbooking, started-event, boundary, and duplicate rules."""
    _, token = _register_and_login_customer(
        db_client, name="Boundary User", email="e2eboundary@example.com"
    )
    empty_hist = db_client.get("/api/bookings/me", headers={"Authorization": f"Bearer {token}"})
    assert empty_hist.status_code == 200
    assert empty_hist.json() == []

    past_event = Event(
        event_code="EVT-E2E-PAST",
        name="Started Event",
        venue="Hall Z",
        category="Tech",
        event_datetime=datetime.now(UTC) - timedelta(minutes=10),
        ticket_price=Decimal("250.00"),
        available_seats=10,
    )
    fixed_boundary = datetime(2027, 8, 1, 10, 0, 0, tzinfo=UTC)
    boundary_event = Event(
        event_code="EVT-E2E-BOUND",
        name="Boundary Event",
        venue="Hall Y",
        category="Tech",
        event_datetime=fixed_boundary,
        ticket_price=Decimal("250.00"),
        available_seats=5,
    )
    db_session.add_all([past_event, boundary_event])
    db_session.commit()
    db_session.refresh(past_event)
    db_session.refresh(boundary_event)

    customer = db_session.scalar(select(User).where(User.email == "e2eboundary@example.com"))
    assert customer is not None

    past_booking = Booking(
        user_id=customer.id,
        event_id=past_event.id,
        tickets=2,
        unit_price=Decimal("250.00"),
        total_price=Decimal("500.00"),
        booking_datetime=datetime.now(UTC) - timedelta(hours=2),
        status="CONFIRMED",
    )
    boundary_booking = Booking(
        user_id=customer.id,
        event_id=boundary_event.id,
        tickets=2,
        unit_price=Decimal("250.00"),
        total_price=Decimal("500.00"),
        booking_datetime=datetime.now(UTC) - timedelta(hours=1),
        status="CONFIRMED",
    )
    db_session.add_all([past_booking, boundary_booking])
    db_session.commit()
    db_session.refresh(past_booking)
    db_session.refresh(boundary_booking)

    assert (
        db_client.post(
            f"/api/events/{past_event.id}/book",
            json={"tickets": 1},
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 409
    )
    assert (
        db_client.post(
            f"/api/events/{boundary_event.id}/book",
            json={"tickets": 6},
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 409
    )
    assert (
        db_client.post(
            f"/api/bookings/{past_booking.id}/cancel",
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 409
    )

    class _FixedDateTime:
        @staticmethod
        def now(tz: object = None) -> datetime:
            assert tz is UTC
            return fixed_boundary

    monkeypatch.setattr("app.services.booking_service.datetime", _FixedDateTime)
    assert (
        db_client.post(
            f"/api/bookings/{boundary_booking.id}/cancel",
            headers={"Authorization": f"Bearer {token}"},
        ).status_code
        == 409
    )
    monkeypatch.undo()

    first_cancel = db_client.post(
        f"/api/bookings/{boundary_booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert first_cancel.status_code == 200
    dup_cancel = db_client.post(
        f"/api/bookings/{boundary_booking.id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert dup_cancel.status_code == 409

    db_session.refresh(past_event)
    db_session.refresh(boundary_event)
    db_session.refresh(past_booking)
    db_session.refresh(boundary_booking)
    assert past_event.available_seats == 10
    assert past_booking.status == "CONFIRMED"
    assert boundary_event.available_seats == 7
    assert boundary_booking.status == "CANCELLED"
