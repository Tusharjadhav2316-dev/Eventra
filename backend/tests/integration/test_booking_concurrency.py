import threading
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.security import create_access_token, hash_password
from app.database.session import get_db
from app.main import create_app
from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User


def _setup_event_and_customers(
    test_engine: Engine,
    *,
    event_code: str,
    available_seats: int,
    customer_count: int,
) -> tuple[int, list[tuple[int, str]]]:
    with Session(bind=test_engine) as session:
        event = Event(
            event_code=event_code,
            name="Concurrency Booking Event",
            venue="Main Hall",
            category="Tech",
            event_datetime=datetime.now(UTC) + timedelta(days=10),
            ticket_price=Decimal("250.00"),
            available_seats=available_seats,
        )
        session.add(event)

        users: list[User] = []
        for idx in range(customer_count):
            user = User(
                name=f"Concurrent Customer {idx}",
                email=f"{event_code.lower()}-user-{idx}@example.com",
                hashed_password=hash_password("StrongPassword123!"),
                role="customer",
            )
            session.add(user)
            users.append(user)

        session.commit()
        session.refresh(event)
        for user in users:
            session.refresh(user)

        tokens = [(user.id, create_access_token(user.id)) for user in users]
        return event.id, tokens


def _cleanup_concurrency_records(
    test_engine: Engine,
    *,
    event_id: int,
    user_ids: list[int],
) -> None:
    with Session(bind=test_engine) as session:
        bookings = session.scalars(select(Booking).where(Booking.event_id == event_id)).all()
        for booking in bookings:
            session.delete(booking)
        session.flush()

        event = session.get(Event, event_id)
        if event is not None:
            session.delete(event)

        for user_id in user_ids:
            user = session.get(User, user_id)
            if user is not None:
                session.delete(user)

        session.commit()


def _make_worker_app(test_engine: Engine) -> FastAPI:
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    application = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    application.dependency_overrides[get_db] = _override_get_db
    return application


def test_concurrent_last_seat_booking_allows_only_one_winner(
    test_engine: Engine,
) -> None:
    """Test A: With 1 seat left, two concurrent requests produce one 201 and one 409."""
    event_id, customer_tokens = _setup_event_and_customers(
        test_engine,
        event_code="EVT-CONC-A",
        available_seats=1,
        customer_count=2,
    )
    user_ids = [uid for uid, _ in customer_tokens]
    barrier = threading.Barrier(2)
    application = _make_worker_app(test_engine)

    def _worker(token: str) -> int:
        with TestClient(application) as worker_client:
            barrier.wait(timeout=5)
            response = worker_client.post(
                f"/api/events/{event_id}/book",
                json={"tickets": 1},
                headers={"Authorization": f"Bearer {token}"},
            )
            return response.status_code

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(_worker, token) for _, token in customer_tokens]
            statuses = sorted(f.result(timeout=15) for f in futures)

        assert statuses == [201, 409]

        with Session(bind=test_engine) as verify_session:
            event = verify_session.get(Event, event_id)
            assert event is not None
            assert event.available_seats == 0

            bookings = verify_session.scalars(
                select(Booking).where(Booking.event_id == event_id)
            ).all()
            assert len(bookings) == 1
            assert bookings[0].status == "CONFIRMED"
            assert bookings[0].tickets == 1
            assert bookings[0].user_id in user_ids
    finally:
        _cleanup_concurrency_records(test_engine, event_id=event_id, user_ids=user_ids)


def test_concurrent_multi_seat_contention_prevents_overselling(
    test_engine: Engine,
) -> None:
    """Test B: With 5 seats, five concurrent 2-ticket requests leave 1 seat and 4 booked."""
    event_id, customer_tokens = _setup_event_and_customers(
        test_engine,
        event_code="EVT-CONC-B",
        available_seats=5,
        customer_count=5,
    )
    user_ids = [uid for uid, _ in customer_tokens]
    barrier = threading.Barrier(5)
    application = _make_worker_app(test_engine)

    def _worker(token: str) -> int:
        with TestClient(application) as worker_client:
            barrier.wait(timeout=5)
            response = worker_client.post(
                f"/api/events/{event_id}/book",
                json={"tickets": 2},
                headers={"Authorization": f"Bearer {token}"},
            )
            return response.status_code

    try:
        with ThreadPoolExecutor(max_workers=5) as pool:
            futures = [pool.submit(_worker, token) for _, token in customer_tokens]
            statuses = [f.result(timeout=15) for f in futures]

        assert statuses.count(201) == 2
        assert statuses.count(409) == 3

        with Session(bind=test_engine) as verify_session:
            event = verify_session.get(Event, event_id)
            assert event is not None
            assert event.available_seats == 1

            bookings = verify_session.scalars(
                select(Booking).where(Booking.event_id == event_id)
            ).all()
            assert len(bookings) == 2
            assert sum(b.tickets for b in bookings) == 4
            assert all(b.status == "CONFIRMED" for b in bookings)
    finally:
        _cleanup_concurrency_records(test_engine, event_id=event_id, user_ids=user_ids)


def test_concurrent_mixed_quantity_bookings_preserve_inventory_invariant(
    test_engine: Engine,
) -> None:
    """Test C: Concurrent requests with varying ticket counts never oversell 10 seats."""
    quantities = [4, 4, 3, 2, 2]
    event_id, customer_tokens = _setup_event_and_customers(
        test_engine,
        event_code="EVT-CONC-C",
        available_seats=10,
        customer_count=len(quantities),
    )
    user_ids = [uid for uid, _ in customer_tokens]
    barrier = threading.Barrier(len(quantities))
    application = _make_worker_app(test_engine)

    def _worker(token: str, qty: int) -> tuple[int, int]:
        with TestClient(application) as worker_client:
            barrier.wait(timeout=5)
            response = worker_client.post(
                f"/api/events/{event_id}/book",
                json={"tickets": qty},
                headers={"Authorization": f"Bearer {token}"},
            )
            return response.status_code, qty

    try:
        with ThreadPoolExecutor(max_workers=len(quantities)) as pool:
            futures = [
                pool.submit(_worker, token, qty)
                for (_, token), qty in zip(customer_tokens, quantities, strict=True)
            ]
            outcomes = [f.result(timeout=15) for f in futures]

        assert all(status in (201, 409) for status, _ in outcomes)
        succeeded_tickets = sum(qty for status, qty in outcomes if status == 201)
        assert succeeded_tickets > 0
        assert succeeded_tickets <= 10

        with Session(bind=test_engine) as verify_session:
            event = verify_session.get(Event, event_id)
            assert event is not None
            assert event.available_seats >= 0
            assert event.available_seats == 10 - succeeded_tickets

            bookings = verify_session.scalars(
                select(Booking).where(Booking.event_id == event_id)
            ).all()
            assert sum(b.tickets for b in bookings) == succeeded_tickets
            assert all(b.status == "CONFIRMED" for b in bookings)
    finally:
        _cleanup_concurrency_records(test_engine, event_id=event_id, user_ids=user_ids)
