# Eventra — Event Ticket Booking System

Eventra is a full-stack Event Ticket Booking System built for the Incubyte Software Craftsperson Apprentice assessment using strict Red-Green-Refactor Test-Driven Development (TDD), layered clean architecture, PostgreSQL transactional safety, and automated end-to-end verification.

It solves the core reliability challenge of event ticketing: enabling customers to discover upcoming events, reserve seats concurrently without overselling, retain price snapshots across booking history, and cancel eligible bookings with exact single-restoration seat accounting, while giving administrators strict role-verified control over event inventory.

---

## Key Features

### Customer
- Register (`POST /api/auth/register`) and sign in (`POST /api/auth/login`) with Argon2 password hashing and HS256 JWT authentication.
- Browse upcoming events (`GET /api/events`, `GET /api/events/search`) with deterministic chronological ordering and offset pagination.
- Search and filter upcoming events by `name`, `venue`, `category`, date range (`start_date`, `end_date` in UTC), and ticket price bounds (`min_price`, `max_price`).
- Inspect live event details (`/events/:eventId`) with real-time seat status badges (`Available`, `Only N seats left`, `Sold Out`).
- Select valid ticket quantities and complete atomic ticket bookings (`POST /api/events/:eventId/book`) returning booking-time `unit_price` and `total_price` snapshots.
- View personal booking history (`/bookings`, `GET /api/bookings/me`) filtered across **All**, **Active**, and **Cancelled** tabs.
- Cancel eligible upcoming confirmed bookings (`POST /api/bookings/:bookingId/cancel`) with server-side ownership, status, and start-time checks that restore seats atomically.

### Administrator
- Database-verified Admin role authorization (`require_admin()` validating live DB user role on every request).
- Admin Dashboard (`/admin`) displaying upcoming event inventory and management actions.
- Create upcoming events (`POST /api/events`) with unique `event_code` and input validation.
- Edit existing events (`PUT /api/events/:eventId`) while preventing direct seat inflation outside the dedicated seat-addition flow.
- Atomically add seat inventory (`POST /api/events/:eventId/seats`) using PostgreSQL row-level locking (`SELECT ... FOR UPDATE`).
- Delete events (`DELETE /api/events/:eventId`) protected by `409 Conflict` when booking history exists.

---

## Technology Stack

- **Backend:** Python 3.11, FastAPI, SQLAlchemy 2.0, PostgreSQL 16, Pydantic v2, Alembic, PyJWT (HS256), Argon2 (`pwdlib[argon2]`), Uvicorn
- **Frontend:** React 18, TypeScript 5.6, Vite 5, Tailwind CSS v4, React Router DOM 7, Axios, Lucide React
- **Testing & Quality Assurance:** Pytest + HTTPX + pytest-cov, Ruff, Vitest + React Testing Library + user-event, Playwright (Chromium E2E & 8-viewport responsive matrix), ESLint
- **Infrastructure & CI:** Docker Compose (PostgreSQL 16 Alpine), GitHub Actions (`.github/workflows/ci.yml`)

---

## Architecture

```text
┌─────────────────────────┐       HTTPS / REST JSON       ┌──────────────────────────┐
│   React SPA Frontend    │  ───────────────────────────► │     FastAPI Backend      │
│  (Vite + React Router)  │  Bearer JWT + CORS Preflight  │  Routes -> Services ->   │
│  VITE_API_BASE_URL      │ ◄───────────────────────────  │  Repositories -> Models  │
└─────────────────────────┘                               └────────────┬─────────────┘
                                                                       │ SQLAlchemy 2.0
                                                                       │ SELECT FOR UPDATE
                                                                       ▼
                                                          ┌──────────────────────────┐
                                                          │      PostgreSQL 16       │
                                                          │  Users / Events /        │
                                                          │  Bookings + Check Constr.│
                                                          └──────────────────────────┘
```

- **Layered Backend:** Routes handle HTTP parsing and status mapping; services own business rules and atomic transaction boundaries (`commit()`/`rollback()`); repositories encapsulate SQLAlchemy queries including `SELECT ... FOR UPDATE` row locks for booking creation, booking cancellation, and seat additions.
- **Authentication & Authorization:** Public registration always creates `role="customer"`. Passwords are hashed with Argon2. JWTs carry `sub`, `iat`, and `exp` (no trusted role claim in JWT); `get_current_user()` and `require_admin()` load the user directly from PostgreSQL.
- **Booking Consistency:** Booking records persist `unit_price` and `total_price` (`CHECK (total_price = unit_price * tickets)`) at booking time, isolated from later event price updates or cancellations.

---

## Project Structure

```text
.
├── .github/workflows/ci.yml                # Backend & frontend CI checks
├── backend/
│   ├── alembic/                            # Alembic migration scripts & env.py
│   ├── app/
│   │   ├── api/routes/                     # auth, events, bookings, health routers
│   │   ├── api/dependencies.py             # get_current_user, require_admin
│   │   ├── core/                           # config, security (Argon2/JWT), exceptions
│   │   ├── database/                       # base & session setup
│   │   ├── models/                         # User, Event, Booking SQLAlchemy models
│   │   ├── repositories/                   # PostgreSQL query & row-locking layer
│   │   ├── schemas/                        # Pydantic v2 request/response DTOs
│   │   ├── services/                       # Transaction-safe domain services
│   │   └── main.py                         # FastAPI app factory & CORS middleware
│   ├── tests/                              # Unit & PostgreSQL integration tests
│   ├── alembic.ini
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── e2e/                                # Playwright journeys, responsive matrix & DB helpers
│   ├── src/
│   │   ├── components/                     # Route guards, admin, booking, event UI
│   │   ├── context/                        # AuthContext & startup /api/auth/me sync
│   │   ├── hooks/                          # useAuth, useDialogAccessibility
│   │   ├── layouts/                        # MainLayout with responsive drawer & skip link
│   │   ├── pages/                          # Public, Customer, and Admin pages
│   │   ├── services/                       # Axios API client & domain service modules
│   │   ├── tests/                          # Vitest + React Testing Library suites
│   │   ├── types/                          # TypeScript DTO interfaces
│   │   └── utils/                          # Error normalization, INR/date formatters
│   ├── eslint.config.js
│   ├── package.json
│   ├── playwright.config.ts
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── vitest.config.ts
│   └── .env.example
├── docs/                                   # Requirements, design, API, testing & deployment docs
├── prompts/                                # Unedited AI session exports (.jsonl)
├── screenshots/phase-7/                    # Real Chromium E2E screenshot evidence (15 PNGs)
├── docker-compose.yml                      # Local PostgreSQL 16 service
├── .gitignore
└── README.md
```

---

## Local Setup Instructions

### 1. Clone the Repository

```powershell
git clone <repository-url>
cd "Event Booker"
```

### 2. Configure Environment Files

Create local `.env` files from the provided examples (never commit `.env` files):

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Edit `backend/.env` with your local PostgreSQL credentials and a strong random `JWT_SECRET_KEY` (minimum 32 bytes and 8 unique characters).

### 3. Start PostgreSQL 16 (Docker Compose)

```powershell
docker compose --env-file backend/.env up -d
```

For backend unit/integration and Playwright E2E tests, also create the isolated `eventra_test_db` database alongside `eventra_db`:

```powershell
docker exec -it eventra_postgres psql -U eventra_user -d eventra_db -c "CREATE DATABASE eventra_test_db;"
```

### 4. Backend Setup, Migrations & Server

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```

Verify health endpoint: `GET http://localhost:8000/api/health` -> `{"status":"healthy","application":"Eventra"}`.

### 5. Frontend Setup & Development Server

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Example Placeholder |
| --- | --- | --- |
| `APP_NAME` | Application title | `Eventra` |
| `APP_ENV` | Environment identifier (`development` / `production`) | `development` |
| `CORS_ORIGINS` | JSON array of allowed browser origins (no wildcard with credentials) | `["http://localhost:5173"]` |
| `POSTGRES_DB` | Docker Compose default PostgreSQL DB name | `eventra_db` |
| `POSTGRES_USER` | PostgreSQL role name | `eventra_user` |
| `POSTGRES_PASSWORD` | PostgreSQL role password | `<local-db-password>` |
| `DATABASE_URL` | Primary SQLAlchemy PostgreSQL URL | `postgresql://<user>:<password>@localhost:5432/eventra_db` |
| `TEST_DATABASE_URL` | Isolated test database URL (`!= DATABASE_URL`) | `postgresql://<user>:<password>@localhost:5432/eventra_test_db` |
| `JWT_SECRET_KEY` | HS256 signing secret (at least 32 bytes, non-placeholder) | `<generate-secure-random-secret>` |
| `JWT_ALGORITHM` | Supported signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime in minutes (`1..43200`) | `30` |

### Frontend (`frontend/.env`)

| Variable | Description | Example Placeholder |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Public FastAPI backend base URL exposed to the browser | `http://localhost:8000` |

*(Only `VITE_*` variables are exposed to client JavaScript bundles. Never place secrets, database credentials, or JWT signing keys in frontend environment variables.)*

---

## Testing & Verification Commands

### Backend (`backend/`)

```powershell
pytest --cov=app
ruff check .
ruff format --check .
alembic check
```

Latest verified local baseline on `feature/phase-7-frontend`:
- **Pytest:** `249 passed`, `97%` coverage
- **Ruff & Alembic:** all lint, format, and migration checks passed

### Frontend (`frontend/`)

```powershell
npm test               # Vitest unit & component suites
npm run lint           # ESLint
npx tsc -b             # TypeScript strict project check
npm run build          # Vite production bundle check
npx playwright test    # Real Chromium E2E & responsive matrix (requires NO_PROXY for localhost if proxy env is set)
```

Latest verified local baseline on `feature/phase-7-frontend`:
- **Vitest:** `23` test files, `106 passed`
- **Playwright Chromium E2E & Responsive Matrix:** `9 passed` (`6` end-to-end user journeys + `8`-viewport responsive layout & dialog containment checks + keyboard focus / reduced-motion + screenshot capture)
- **ESLint, TypeScript, Vite Build:** all passed cleanly

---

## Screenshots (`screenshots/phase-7/`)

Representative screenshots captured directly from real Chromium sessions running against FastAPI and PostgreSQL (`eventra_test_db`):

| Public Discovery (Desktop) | Public Discovery (Mobile `375×812`) |
| :---: | :---: |
| ![Event Discovery Desktop](screenshots/phase-7/01-home-desktop.png) | ![Event Discovery Mobile](screenshots/phase-7/02-home-mobile.png) |

| Event Details | Booking Confirmation |
| :---: | :---: |
| ![Event Details](screenshots/phase-7/05-event-details.png) | ![Booking Confirmation](screenshots/phase-7/06-booking-confirmation.png) |

| My Bookings & Cancellation | Admin Dashboard |
| :---: | :---: |
| ![Booking Cancellation Result](screenshots/phase-7/08-cancellation-result.png) | ![Admin Dashboard](screenshots/phase-7/09-admin-dashboard.png) |

| Admin Mobile Cards (`375×812`) | Booking Conflict Guard (`409`) |
| :---: | :---: |
| ![Admin Mobile](screenshots/phase-7/14-admin-mobile.png) | ![Delete Conflict Guard](screenshots/phase-7/15-delete-conflict-error.png) |

Additional verified screenshots (`03-login.png`, `04-register.png`, `07-my-bookings.png`, `10-create-event.png`, `11-edit-event.png`, `12-add-seats.png`, `13-mobile-navigation.png`) and full E2E evidence are cataloged in [docs/phase-7-stage-8-e2e-report.md](docs/phase-7-stage-8-e2e-report.md).

---

## Engineering Practices

- **Strict Red-Green-Refactor TDD:** Features across backend and frontend were built test-first with focused unit, integration, concurrency, and browser tests.
- **Separation of Concerns:** Clean FastAPI routes -> services -> repositories -> SQLAlchemy models on the backend; typed Axios service clients -> AuthContext -> route guards -> accessible UI components on the frontend.
- **Transaction & Concurrency Safety:** PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) protects ticket booking, seat additions, and cancellations; database check constraints enforce non-negative pricing/seats and `total_price = unit_price * tickets`.
- **Booking Price Snapshots:** Bookings store booking-time `unit_price` and `total_price`, unaffected by subsequent administrative event edits.
- **Responsive & Accessible UI:** Tested across `320px` to `1920px` viewports, with skip links, semantic landmarks, dialog focus restoration, `Escape` dismissal, and `prefers-reduced-motion` support.
- **AI Transparency:** AI-assisted commits include `Co-authored-by` trailers and unedited transcripts are preserved in `prompts/`.

---

## Documentation Index

- [Requirements Specification](docs/requirements.md)
- [System Architecture & Database Design](docs/system-design.md)
- [REST API Specification](docs/api-specification.md)
- [Test Scenarios & Roadmap](docs/test-scenarios.md)
- [Frontend Design System](docs/frontend-design-system.md)
- [Frontend Page Specification](docs/frontend-page-specification.md)
- [Frontend Testing Strategy](docs/frontend-testing-strategy.md)
- [Phase 7 Stage 8 Live E2E & Screenshot Report](docs/phase-7-stage-8-e2e-report.md)
- [Production Deployment Readiness Guide](docs/deployment-readiness.md)

---

## Known Limitations

- **Client-Side JWT Storage:** Access tokens are stored in browser `localStorage` rather than `HttpOnly` cookies (consistent with the Bearer token contract; XSS defense relies on React's default escaping and strict output handling).
- **Automated Accessibility Scope:** Component tests and Playwright verify keyboard navigation, landmarks, focus restoration, reduced motion, and layout overflow, but full screen-reader / WCAG 2.2 AA certification has not been externally audited.
- **Public Pagination Cap:** Admin dashboard fetches up to 100 upcoming events per request without multi-page admin controls implemented yet, and public discovery uses offset pagination (`12` per page) without total-count metadata.
- **Email Domain Validation:** Pydantic `email-validator` rejects RFC-reserved special-use domains such as `.test` during registration.
