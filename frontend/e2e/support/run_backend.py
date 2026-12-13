"""Launch FastAPI strictly bound to the isolated eventra_test_db database."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

PROJECT_ROOT = Path(__file__).resolve().parents[3]
BACKEND_DIR = PROJECT_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings


def main() -> int:
    settings = Settings(_env_file=BACKEND_DIR / ".env")
    if not settings.test_database_url:
        raise RuntimeError("TEST_DATABASE_URL is not configured in backend/.env.")

    test_url = make_url(settings.test_database_url)
    if test_url.database != "eventra_test_db":
        raise RuntimeError(f"Refusing to start backend against '{test_url.database}'.")

    if settings.database_url:
        dev_url = make_url(settings.database_url)
        if dev_url.database == test_url.database or test_url.database == "eventra_db":
            raise RuntimeError(
                "TEST_DATABASE_URL must be strictly isolated from development DB."
            )

    engine = create_engine(settings.test_database_url, pool_pre_ping=True)
    try:
        with engine.connect() as conn:
            current_db = conn.execute(text("SELECT current_database()")).scalar_one()
            if current_db != "eventra_test_db":
                raise RuntimeError(f"Unexpected PostgreSQL database '{current_db}'.")
    finally:
        engine.dispose()

    print("Verified isolated PostgreSQL target: eventra_test_db", flush=True)

    child_env = os.environ.copy()
    child_env["DATABASE_URL"] = settings.test_database_url
    child_env["CORS_ORIGINS"] = '["http://localhost:5173"]'

    completed = subprocess.run(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        cwd=BACKEND_DIR,
        env=child_env,
        check=False,
    )
    return completed.returncode


if __name__ == "__main__":
    raise SystemExit(main())
