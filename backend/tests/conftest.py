from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401  # Ensure all ORM models register with Base.metadata
from app.core.config import get_settings
from app.database.base import Base
from app.database.session import create_db_engine, get_db
from app.main import create_app


def _validate_test_database_url(test_url_str: str, dev_url_str: str) -> None:
    """Ensure tests run strictly against an isolated PostgreSQL test database."""
    if not test_url_str:
        raise RuntimeError(
            "TEST_DATABASE_URL is not configured. Set it in backend/.env before running DB tests."
        )

    test_url = make_url(test_url_str)
    if not test_url.drivername.startswith("postgresql"):
        raise RuntimeError(f"Tests must use PostgreSQL, got driver '{test_url.drivername}'.")

    if dev_url_str:
        dev_url = make_url(dev_url_str)
        if test_url == dev_url or test_url.database == dev_url.database:
            raise RuntimeError(
                "TEST_DATABASE_URL must point to a separate database from DATABASE_URL."
            )


@pytest.fixture(scope="session")
def test_engine() -> Generator[Engine, None, None]:
    """Create a session-scoped PostgreSQL test engine and clean schema."""
    settings = get_settings()
    _validate_test_database_url(settings.test_database_url, settings.database_url)

    engine = create_db_engine(settings.test_database_url)
    with engine.connect() as conn:
        current_db = conn.execute(text("SELECT current_database()")).scalar_one()
        assert current_db != "eventra_db", "Refusing to run test setup against eventra_db."

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    try:
        yield engine
    finally:
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def db_session(test_engine: Engine) -> Generator[Session, None, None]:
    """Provide an isolated PostgreSQL session that rolls back after each test."""
    connection = test_engine.connect()
    outer_tx = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")

    try:
        yield session
    finally:
        session.close()
        if outer_tx.is_active:
            outer_tx.rollback()
        connection.close()


@pytest.fixture(scope="session")
def test_db_session_factory() -> sessionmaker[Session] | None:
    """Provide a session factory for HTTP client overrides when TEST_DATABASE_URL is set."""
    settings = get_settings()
    if not settings.test_database_url:
        return None
    engine = create_db_engine(settings.test_database_url)
    return sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture()
def client(
    test_db_session_factory: sessionmaker[Session] | None,
) -> Generator[TestClient, None, None]:
    """Return a FastAPI TestClient isolated from dev/prod database state."""
    application = create_app()

    if test_db_session_factory is not None:

        def _override_get_db() -> Generator[Session, None, None]:
            db = test_db_session_factory()
            try:
                yield db
            finally:
                db.close()

        application.dependency_overrides[get_db] = _override_get_db

    with TestClient(application) as test_client:
        yield test_client


@pytest.fixture()
def db_client(db_session: Session) -> Generator[TestClient, None, None]:
    """Return a FastAPI TestClient bound to the rolled-back test db_session."""
    application = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    application.dependency_overrides[get_db] = _override_get_db

    with TestClient(application) as test_client:
        yield test_client
