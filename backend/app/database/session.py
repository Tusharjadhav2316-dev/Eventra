from collections.abc import Generator

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


def create_db_engine(database_url: str) -> Engine:
    """Create a configured SQLAlchemy engine for the given database URL."""
    return create_engine(database_url, pool_pre_ping=True)


def _init_session_factory() -> tuple[Engine | None, sessionmaker[Session] | None]:
    settings = get_settings()
    if not settings.database_url:
        return None, None
    db_engine = create_db_engine(settings.database_url)
    factory = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    return db_engine, factory


engine, SessionLocal = _init_session_factory()


def get_db() -> Generator[Session, None, None]:
    """Yield a SQLAlchemy database session for FastAPI route dependencies."""
    if SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured.")
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def verify_database_connection(target_engine: Engine | None = None) -> bool:
    """Execute a lightweight query to verify database connectivity."""
    active_engine = target_engine or engine
    if active_engine is None:
        raise RuntimeError("DATABASE_URL is not configured.")
    with active_engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return True
