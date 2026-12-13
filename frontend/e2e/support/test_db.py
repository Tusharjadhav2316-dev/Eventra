"""Isolated PostgreSQL E2E database seeding and inspection helper.

Reads configuration from backend/.env in memory without logging secrets and
refuses to operate against any database other than `eventra_test_db`.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

PROJECT_ROOT = Path(__file__).resolve().parents[3]
BACKEND_DIR = PROJECT_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings
from app.core.security import hash_password
from app.models.booking import Booking
from app.models.event import Event
from app.models.user import User

EXPECTED_TEST_DB_NAME = "eventra_test_db"
FORBIDDEN_DB_NAME = "eventra_db"


def get_verified_test_db_url() -> str:
    """Validate and return TEST_DATABASE_URL without exposing credentials."""
    settings = Settings(_env_file=BACKEND_DIR / ".env")
    if not settings.test_database_url:
        raise RuntimeError("TEST_DATABASE_URL is not configured in backend/.env.")

    test_url = make_url(settings.test_database_url)
    if not test_url.drivername.startswith("postgresql"):
        raise RuntimeError(f"Expected PostgreSQL driver, got '{test_url.drivername}'.")

    if test_url.database != EXPECTED_TEST_DB_NAME:
        raise RuntimeError(
            f"Refusing to mutate database '{test_url.database}'; expected '{EXPECTED_TEST_DB_NAME}'."
        )

    if settings.database_url:
        dev_url = make_url(settings.database_url)
        if (
            dev_url.database == test_url.database
            or test_url.database == FORBIDDEN_DB_NAME
        ):
            raise RuntimeError(
                "TEST_DATABASE_URL is not isolated from development DATABASE_URL."
            )

    return settings.test_database_url


def create_verified_test_engine():
    """Create SQLAlchemy engine and confirm active PostgreSQL database identity."""
    url = get_verified_test_db_url()
    engine = create_engine(url, pool_pre_ping=True)
    with engine.connect() as conn:
        current_db = conn.execute(text("SELECT current_database()")).scalar_one()
        if current_db != EXPECTED_TEST_DB_NAME or current_db == FORBIDDEN_DB_NAME:
            raise RuntimeError(
                f"PostgreSQL connection resolved to unexpected database '{current_db}'."
            )
    return engine, url


def reset_and_seed() -> None:
    """Reset public schema on eventra_test_db, run Alembic, and insert seed data."""
    engine, test_url = create_verified_test_engine()
    try:
        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
            conn.execute(text("CREATE SCHEMA public"))
    finally:
        engine.dispose()

    child_env = os.environ.copy()
    child_env["DATABASE_URL"] = test_url
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        env=child_env,
        check=True,
        capture_output=True,
        text=True,
    )

    engine, _ = create_verified_test_engine()
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)

    try:
        with Session(engine) as session:
            admin = User(
                name="Neha Admin",
                email="e2e.admin@example.com",
                hashed_password=hash_password("AdminPass123!"),
                role="admin",
            )
            customer = User(
                name="Aarav Customer",
                email="e2e.customer@example.com",
                hashed_password=hash_password("CustomerPass123!"),
                role="customer",
            )
            other_customer = User(
                name="Meera Other",
                email="e2e.other@example.com",
                hashed_password=hash_password("OtherPass123!"),
                role="customer",
            )
            session.add_all([admin, customer, other_customer])
            session.flush()

            seed_events: list[Event] = [
                Event(
                    event_code="EVT-E2E-TECH-01",
                    name="Systems Architecture Summit",
                    venue="Bengaluru Convention Center",
                    category="Technology",
                    event_datetime=now + timedelta(days=30),
                    ticket_price=Decimal("1499.00"),
                    available_seats=50,
                ),
                Event(
                    event_code="EVT-E2E-LIMITED-02",
                    name="PostgreSQL Concurrency Workshop",
                    venue="Indiranagar Tech Loft",
                    category="Workshop",
                    event_datetime=now + timedelta(days=35),
                    ticket_price=Decimal("799.00"),
                    available_seats=5,
                ),
                Event(
                    event_code="EVT-E2E-SOLDOUT-03",
                    name="Sold Out Chamber Recital",
                    venue="Mumbai Royal Opera House",
                    category="Music",
                    event_datetime=now + timedelta(days=40),
                    ticket_price=Decimal("1999.00"),
                    available_seats=0,
                ),
                Event(
                    event_code="EVT-E2E-BOOKED-04",
                    name="Distributed Systems Forum",
                    venue="Pune Civic Auditorium",
                    category="Conference",
                    event_datetime=now + timedelta(days=45),
                    ticket_price=Decimal("1250.00"),
                    available_seats=22,
                ),
                Event(
                    event_code="EVT-E2E-MUSIC-05",
                    name="Acoustic Jazz Evening",
                    venue="Delhi Amphitheatre",
                    category="Music",
                    event_datetime=now + timedelta(days=50),
                    ticket_price=Decimal("650.00"),
                    available_seats=80,
                ),
                Event(
                    event_code="EVT-E2E-DESIGN-06",
                    name="Design Systems Roundtable",
                    venue="Hyderabad Design Hub",
                    category="Design",
                    event_datetime=now + timedelta(days=55),
                    ticket_price=Decimal("499.00"),
                    available_seats=40,
                ),
                Event(
                    event_code="EVT-E2E-CLOUD-07",
                    name="Cloud Native Practitioners Day",
                    venue="Bengaluru Convention Center",
                    category="Technology",
                    event_datetime=now + timedelta(days=60),
                    ticket_price=Decimal("1100.00"),
                    available_seats=65,
                ),
                Event(
                    event_code="EVT-E2E-DEVOPS-08",
                    name="Observability Hands-On Lab",
                    venue="Chennai Engineering Arena",
                    category="Workshop",
                    event_datetime=now + timedelta(days=65),
                    ticket_price=Decimal("899.00"),
                    available_seats=30,
                ),
                Event(
                    event_code="EVT-E2E-DATA-09",
                    name="Data Engineering Colloquium",
                    venue="Mumbai BKC Hall",
                    category="Conference",
                    event_datetime=now + timedelta(days=70),
                    ticket_price=Decimal("1750.00"),
                    available_seats=90,
                ),
                Event(
                    event_code="EVT-E2E-ART-10",
                    name="Modern Typography Exhibition",
                    venue="Kochi Heritage Pavilion",
                    category="Design",
                    event_datetime=now + timedelta(days=75),
                    ticket_price=Decimal("350.00"),
                    available_seats=45,
                ),
                Event(
                    event_code="EVT-E2E-AI-11",
                    name="Applied Machine Learning Forum",
                    venue="Bengaluru Science Gallery",
                    category="Technology",
                    event_datetime=now + timedelta(days=80),
                    ticket_price=Decimal("2200.00"),
                    available_seats=100,
                ),
                Event(
                    event_code="EVT-E2E-INDIE-12",
                    name="Indie Folk Night Live",
                    venue="Pune Open Courtyard",
                    category="Music",
                    event_datetime=now + timedelta(days=85),
                    ticket_price=Decimal("550.00"),
                    available_seats=70,
                ),
                Event(
                    event_code="EVT-E2E-SECURITY-13",
                    name="Web Security Threat Modeling",
                    venue="Delhi Cyber Center",
                    category="Workshop",
                    event_datetime=now + timedelta(days=90),
                    ticket_price=Decimal("999.00"),
                    available_seats=35,
                ),
                Event(
                    event_code="EVT-E2E-CLEAN-14",
                    name="Clean Code Craftsmanship Clinic",
                    venue="Ahmedabad Innovation Hall",
                    category="Conference",
                    event_datetime=now + timedelta(days=95),
                    ticket_price=Decimal("1299.00"),
                    available_seats=60,
                ),
                Event(
                    event_code="EVT-E2E-PAST-15",
                    name="Archived Legacy Kickoff",
                    venue="Bengaluru Old Annex",
                    category="Conference",
                    event_datetime=now - timedelta(days=10),
                    ticket_price=Decimal("500.00"),
                    available_seats=10,
                ),
            ]
            session.add_all(seed_events)
            session.flush()

            booked_upcoming = next(
                e for e in seed_events if e.event_code == "EVT-E2E-BOOKED-04"
            )
            past_event = next(
                e for e in seed_events if e.event_code == "EVT-E2E-PAST-15"
            )

            other_booking = Booking(
                user_id=other_customer.id,
                event_id=booked_upcoming.id,
                tickets=2,
                unit_price=booked_upcoming.ticket_price,
                total_price=booked_upcoming.ticket_price * 2,
                status="CONFIRMED",
            )
            past_booking = Booking(
                user_id=customer.id,
                event_id=past_event.id,
                tickets=1,
                unit_price=past_event.ticket_price,
                total_price=past_event.ticket_price,
                status="CONFIRMED",
            )
            session.add_all([other_booking, past_booking])
            session.commit()

            payload = {
                "database": EXPECTED_TEST_DB_NAME,
                "users": {
                    "admin": admin.email,
                    "customer": customer.email,
                    "other_customer": other_customer.email,
                },
                "events": {
                    event.event_code: {
                        "id": event.id,
                        "name": event.name,
                        "available_seats": event.available_seats,
                    }
                    for event in seed_events
                },
                "bookings": {
                    "other_user_booking_id": other_booking.id,
                    "past_event_booking_id": past_booking.id,
                },
            }
            print(json.dumps(payload))
    finally:
        engine.dispose()


def inspect_event(event_id: int) -> None:
    engine, _ = create_verified_test_engine()
    try:
        with Session(engine) as session:
            event = session.get(Event, event_id)
            if event is None:
                print(json.dumps({"found": False, "id": event_id}))
                return
            booking_count = session.scalar(
                select(func.count(Booking.id)).where(Booking.event_id == event_id)
            )
            print(
                json.dumps(
                    {
                        "found": True,
                        "id": event.id,
                        "event_code": event.event_code,
                        "name": event.name,
                        "available_seats": event.available_seats,
                        "ticket_price": str(event.ticket_price),
                        "booking_count": booking_count or 0,
                    }
                )
            )
    finally:
        engine.dispose()


def inspect_booking(booking_id: int) -> None:
    engine, _ = create_verified_test_engine()
    try:
        with Session(engine) as session:
            booking = session.get(Booking, booking_id)
            if booking is None:
                print(json.dumps({"found": False, "id": booking_id}))
                return
            print(
                json.dumps(
                    {
                        "found": True,
                        "id": booking.id,
                        "user_id": booking.user_id,
                        "event_id": booking.event_id,
                        "tickets": booking.tickets,
                        "unit_price": str(booking.unit_price),
                        "total_price": str(booking.total_price),
                        "status": booking.status,
                    }
                )
            )
    finally:
        engine.dispose()


def inspect_user(email: str) -> None:
    engine, _ = create_verified_test_engine()
    try:
        with Session(engine) as session:
            user = session.scalar(select(User).where(User.email == email.lower()))
            if user is None:
                print(json.dumps({"found": False, "email": email}))
                return
            print(
                json.dumps(
                    {
                        "found": True,
                        "id": user.id,
                        "name": user.name,
                        "email": user.email,
                        "role": user.role,
                    }
                )
            )
    finally:
        engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Eventra E2E isolated test DB helper")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("reset-and-seed")
    p_event = sub.add_parser("inspect-event")
    p_event.add_argument("--id", type=int, required=True)
    p_booking = sub.add_parser("inspect-booking")
    p_booking.add_argument("--id", type=int, required=True)
    p_user = sub.add_parser("inspect-user")
    p_user.add_argument("--email", required=True)

    args = parser.parse_args()
    if args.command == "reset-and-seed":
        reset_and_seed()
    elif args.command == "inspect-event":
        inspect_event(args.id)
    elif args.command == "inspect-booking":
        inspect_booking(args.id)
    elif args.command == "inspect-user":
        inspect_user(args.email)


if __name__ == "__main__":
    main()
