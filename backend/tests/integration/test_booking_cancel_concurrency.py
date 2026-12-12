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


def _cleanup_records(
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


def test_concurrent_duplicate_cancellations_restore_seats_exactly_once(
    test_engine: Engine,
) -> None:
    """Scenario A: Two simultaneous cancellations on one booking yield [200, 409] and 10 seats."""
    with Session(bind=test_engine) as setup_session:
        event = Event(
            event_code="EVT-CANC-CONC-A",
            name="Concurrent Duplicate Cancel Event",
            venue="Hall A",
            category="Tech",
            event_datetime=datetime.now(UTC) + timedelta(days=10),
            ticket_price=Decimal("300.00"),
            available_seats=7,
        )
        customer = User(
            name="Cancel Owner",
            email="conccanca@example.com",
            hashed_password=hash_password("StrongPassword123!"),
            role="customer",
        )
        setup_session.add_all([event, customer])
        setup_session.flush()

        booking = Booking(
            user_id=customer.id,
            event_id=event.id,
            tickets=3,
            unit_price=Decimal("300.00"),
            total_price=Decimal("900.00"),
            booking_datetime=datetime.now(UTC) - timedelta(hours=1),
            status="CONFIRMED",
        )
        setup_session.add(booking)
        setup_session.commit()
        event_id, customer_id, booking_id = event.id, customer.id, booking.id
        token = create_access_token(customer_id)

    barrier = threading.Barrier(2)
    application = _make_worker_app(test_engine)

    def _worker() -> int:
        with TestClient(application) as worker_client:
            barrier.wait(timeout=5)
            resp = worker_client.post(
                f"/api/bookings/{booking_id}/cancel",
                headers={"Authorization": f"Bearer {token}"},
            )
            return resp.status_code

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(_worker) for _ in range(2)]
            statuses = sorted(f.result(timeout=15) for f in futures)

        assert statuses == [200, 409]

        with Session(bind=test_engine) as verify_session:
            persisted_booking = verify_session.get(Booking, booking_id)
            persisted_event = verify_session.get(Event, event_id)
            assert persisted_booking is not None
            assert persisted_booking.status == "CANCELLED"
            assert persisted_event is not None
            assert persisted_event.available_seats == 10
    finally:
        _cleanup_records(test_engine, event_id=event_id, user_ids=[customer_id])


def test_concurrent_cancellation_and_new_booking_preserve_inventory(
    test_engine: Engine,
) -> None:
    """Scenario B: Simultaneous cancellation and booking serialize cleanly via event lock."""
    with Session(bind=test_engine) as setup_session:
        event = Event(
            event_code="EVT-CANC-CONC-B",
            name="Concurrent Cancel + Book Event",
            venue="Hall B",
            category="Music",
            event_datetime=datetime.now(UTC) + timedelta(days=10),
            ticket_price=Decimal("500.00"),
            available_seats=5,
        )
        canceller = User(
            name="Cancelling Customer",
            email="conccancb1@example.com",
            hashed_password=hash_password("StrongPassword123!"),
            role="customer",
        )
        buyer = User(
            name="Booking Customer",
            email="conccancb2@example.com",
            hashed_password=hash_password("StrongPassword123!"),
            role="customer",
        )
        setup_session.add_all([event, canceller, buyer])
        setup_session.flush()

        existing_booking = Booking(
            user_id=canceller.id,
            event_id=event.id,
            tickets=3,
            unit_price=Decimal("500.00"),
            total_price=Decimal("1500.00"),
            booking_datetime=datetime.now(UTC) - timedelta(hours=1),
            status="CONFIRMED",
        )
        setup_session.add(existing_booking)
        setup_session.commit()
        event_id = event.id
        canceller_id = canceller.id
        buyer_id = buyer.id
        existing_booking_id = existing_booking.id
        canceller_token = create_access_token(canceller_id)
        buyer_token = create_access_token(buyer_id)

    barrier = threading.Barrier(2)
    application = _make_worker_app(test_engine)

    def _cancel_worker() -> int:
        with TestClient(application) as worker_client:
            barrier.wait(timeout=5)
            return worker_client.post(
                f"/api/bookings/{existing_booking_id}/cancel",
                headers={"Authorization": f"Bearer {canceller_token}"},
            ).status_code

    def _book_worker() -> int:
        with TestClient(application) as worker_client:
            barrier.wait(timeout=5)
            return worker_client.post(
                f"/api/events/{event_id}/book",
                json={"tickets": 2},
                headers={"Authorization": f"Bearer {buyer_token}"},
            ).status_code

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            cancel_future = pool.submit(_cancel_worker)
            book_future = pool.submit(_book_worker)
            cancel_status = cancel_future.result(timeout=15)
            book_status = book_future.result(timeout=15)

        assert cancel_status == 200
        assert book_status == 201

        with Session(bind=test_engine) as verify_session:
            persisted_event = verify_session.get(Event, event_id)
            assert persisted_event is not None
            assert persisted_event.available_seats == 6

            bookings = verify_session.scalars(
                select(Booking).where(Booking.event_id == event_id)
            ).all()
            confirmed_tickets = sum(b.tickets for b in bookings if b.status == "CONFIRMED")
            cancelled_tickets = sum(b.tickets for b in bookings if b.status == "CANCELLED")
            assert confirmed_tickets == 2
            assert cancelled_tickets == 3
    finally:
        _cleanup_records(test_engine, event_id=event_id, user_ids=[canceller_id, buyer_id])


def test_concurrent_multiple_cancellations_on_same_event_restore_all_seats(
    test_engine: Engine,
) -> None:
    """Scenario C: Concurrent cancellations of distinct bookings restore total sum without loss."""
    quantities = [2, 3, 4]
    with Session(bind=test_engine) as setup_session:
        event = Event(
            event_code="EVT-CANC-CONC-C",
            name="Concurrent Multi Cancel Event",
            venue="Hall C",
            category="Tech",
            event_datetime=datetime.now(UTC) + timedelta(days=10),
            ticket_price=Decimal("200.00"),
            available_seats=1,
        )
        setup_session.add(event)
        setup_session.flush()

        targets: list[tuple[int, int, str]] = []
        for idx, qty in enumerate(quantities):
            user = User(
                name=f"Multi Cancel Customer {idx}",
                email=f"conccancc-{idx}@example.com",
                hashed_password=hash_password("StrongPassword123!"),
                role="customer",
            )
            setup_session.add(user)
            setup_session.flush()

            booking = Booking(
                user_id=user.id,
                event_id=event.id,
                tickets=qty,
                unit_price=Decimal("200.00"),
                total_price=Decimal("200.00") * qty,
                booking_datetime=datetime.now(UTC) - timedelta(hours=1),
                status="CONFIRMED",
            )
            setup_session.add(booking)
            setup_session.flush()
            targets.append((booking.id, user.id, create_access_token(user.id)))

        setup_session.commit()
        event_id = event.id
        user_ids = [uid for _, uid, _ in targets]

    barrier = threading.Barrier(len(targets))
    application = _make_worker_app(test_engine)

    def _worker(booking_id: int, token: str) -> int:
        with TestClient(application) as worker_client:
            barrier.wait(timeout=5)
            return worker_client.post(
                f"/api/bookings/{booking_id}/cancel",
                headers={"Authorization": f"Bearer {token}"},
            ).status_code

    try:
        with ThreadPoolExecutor(max_workers=len(targets)) as pool:
            futures = [pool.submit(_worker, b_id, tok) for b_id, _, tok in targets]
            statuses = [f.result(timeout=15) for f in futures]

        assert statuses == [200, 200, 200]

        with Session(bind=test_engine) as verify_session:
            persisted_event = verify_session.get(Event, event_id)
            assert persisted_event is not None
            assert persisted_event.available_seats == 10

            bookings = verify_session.scalars(
                select(Booking).where(Booking.event_id == event_id)
            ).all()
            assert len(bookings) == 3
            assert all(b.status == "CANCELLED" for b in bookings)
    finally:
        _cleanup_records(test_engine, event_id=event_id, user_ids=user_ids)
