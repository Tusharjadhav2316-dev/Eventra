from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

from alembic import command
from app.core.config import get_settings

DISPOSABLE_DB_NAME = "eventra_migration_test_db"


def _build_alembic_config(database_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", database_url)
    return alembic_cfg


def test_alembic_upgrade_downgrade_upgrade_cycle_on_disposable_db() -> None:
    """Verify initial migration cleanly upgrades, downgrades, and re-upgrades."""
    settings = get_settings()
    assert settings.test_database_url, "TEST_DATABASE_URL must be set for migration tests."

    base_url = make_url(settings.test_database_url)
    assert base_url.database != "eventra_db"

    admin_engine = create_engine(
        base_url.set(database="postgres"),
        isolation_level="AUTOCOMMIT",
    )
    disposable_url = base_url.set(database=DISPOSABLE_DB_NAME)
    disposable_url_str = disposable_url.render_as_string(hide_password=False)

    with admin_engine.connect() as conn:
        conn.execute(text(f"DROP DATABASE IF EXISTS {DISPOSABLE_DB_NAME} WITH (FORCE)"))
        conn.execute(text(f"CREATE DATABASE {DISPOSABLE_DB_NAME}"))

    disposable_engine = create_engine(disposable_url_str)
    try:
        alembic_cfg = _build_alembic_config(disposable_url_str)

        command.upgrade(alembic_cfg, "head")
        inspector = inspect(disposable_engine)
        tables = set(inspector.get_table_names())
        assert {"users", "events", "bookings", "alembic_version"}.issubset(tables)

        booking_fks = inspector.get_foreign_keys("bookings")
        assert {fk["referred_table"] for fk in booking_fks} == {"users", "events"}
        assert all(fk["options"].get("ondelete") == "RESTRICT" for fk in booking_fks)

        event_checks = {ck["name"] for ck in inspector.get_check_constraints("events")}
        assert {
            "ck_events_ticket_price_non_negative",
            "ck_events_available_seats_non_negative",
        }.issubset(event_checks)

        booking_checks = {ck["name"] for ck in inspector.get_check_constraints("bookings")}
        assert {
            "ck_bookings_tickets_positive",
            "ck_bookings_unit_price_non_negative",
            "ck_bookings_total_price_non_negative",
            "ck_bookings_total_price_consistency",
            "ck_bookings_status",
        }.issubset(booking_checks)

        command.downgrade(alembic_cfg, "-1")
        disposable_engine.dispose()
        disposable_engine = create_engine(disposable_url_str)
        inspector = inspect(disposable_engine)
        remaining_tables = set(inspector.get_table_names())
        assert "users" not in remaining_tables
        assert "events" not in remaining_tables
        assert "bookings" not in remaining_tables

        command.upgrade(alembic_cfg, "head")
        disposable_engine.dispose()
        disposable_engine = create_engine(disposable_url_str)
        inspector = inspect(disposable_engine)
        assert {"users", "events", "bookings"}.issubset(set(inspector.get_table_names()))
    finally:
        disposable_engine.dispose()
        with admin_engine.connect() as conn:
            conn.execute(text(f"DROP DATABASE IF EXISTS {DISPOSABLE_DB_NAME} WITH (FORCE)"))
        admin_engine.dispose()
