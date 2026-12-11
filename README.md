# Eventra — Event Ticket Booking System

Eventra is a full-stack Event Ticket Booking System built using Test-Driven Development (TDD), clean architecture, and SOLID principles.

> **Status:** Project foundation and development environment initialized. Business features will be implemented incrementally via Red-Green-Refactor TDD cycles.

## Tech Stack

- **Backend:** Python 3.11+, FastAPI, SQLAlchemy 2.x, PostgreSQL 16, Alembic, Pydantic v2, PyJWT, Argon2 (`pwdlib[argon2]`), Pytest, HTTPX, Ruff
- **Frontend:** React, TypeScript, Vite, Tailwind CSS v4, React Router, Axios, Lucide React, ESLint, Vitest, React Testing Library
- **Infrastructure:** Docker Compose (PostgreSQL), GitHub Actions

## Project Structure

```text
.
├── backend/                # FastAPI application, Alembic migrations, Pytest suite
├── frontend/               # React + TypeScript + Vite + Tailwind CSS application
├── prompts/                # Unedited AI conversation exports (for transparency)
├── screenshots/            # UI/test verification screenshots
├── .github/workflows/      # CI pipeline definitions
├── docker-compose.yml      # Local PostgreSQL service
├── .gitignore
└── README.md
```

## Quick Start

### 1. Configure Environment Variables

Backend (`backend/.env`):

```powershell
Copy-Item backend/.env.example backend/.env
```

Update `POSTGRES_PASSWORD`, `DATABASE_URL`, `TEST_DATABASE_URL`, and `JWT_SECRET_KEY` in `backend/.env`.

Frontend (`frontend/.env`):

```powershell
Copy-Item frontend/.env.example frontend/.env
```

### 2. Start PostgreSQL (Docker)

```powershell
docker compose --env-file backend/.env up -d
```

If using a local PostgreSQL installation instead of Docker, create the `eventra_db` database and `eventra_user` role, then set `DATABASE_URL` in `backend/.env`.

### 3. Run the Backend

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload
```

Health check: `GET http://localhost:8000/api/health`

### 4. Run the Frontend

```powershell
cd frontend
npm run dev
```

Frontend dev server: `http://localhost:5173`

## Testing & Code Quality

### Backend

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest --cov=app
ruff check .
ruff format --check .
```

### Frontend

```powershell
cd frontend
npm test
npm run lint
npm run build
```

## Development Workflow

- **Strict TDD:** Every feature follows **Red** (failing test) -> **Green** (minimal implementation) -> **Refactor** (clean design while keeping tests green).
- **AI Transparency:** Commits made with AI assistance must include the appropriate `Co-authored-by` trailer, and original AI conversation exports are stored unedited in `prompts/`.
