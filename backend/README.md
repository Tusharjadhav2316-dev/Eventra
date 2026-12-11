# Eventra Backend

FastAPI + SQLAlchemy 2.x + PostgreSQL backend for the Eventra Event Ticket Booking System.

## Setup

1. Create and activate the virtual environment:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

2. Install dependencies:

```powershell
pip install -r requirements.txt
```

3. Configure environment variables:

```powershell
Copy-Item .env.example .env
# Edit .env with your local PostgreSQL password and JWT secret key
```

4. Start PostgreSQL from the project root:

```powershell
docker compose --env-file backend/.env up -d
```

5. Run the development server:

```powershell
uvicorn app.main:app --reload
```

6. Run tests and linting:

```powershell
pytest --cov=app
ruff check .
ruff format --check .
```
