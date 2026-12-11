from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.database.session import create_db_engine, get_db
from app.main import create_app


@pytest.fixture(scope="session")
def test_db_session_factory() -> sessionmaker[Session] | None:
    """Provide an isolated test database session factory when TEST_DATABASE_URL is set.

    Tests that require database persistence can request a session from this factory
    instead of touching development or production databases.
    """
    settings = get_settings()
    if not settings.test_database_url:
        return None
    test_engine = create_db_engine(settings.test_database_url)
    return sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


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
