# Eventra — System Design Document

> **Document Purpose:** Defines the layered architecture, PostgreSQL schema, authentication/authorization pipeline, transaction-safe booking and cancellation protocols, database-level search strategy, frontend structure, and key engineering decisions for Eventra.

---

## A. Architecture Overview

Eventra follows a decoupled client-server architecture:

```text
React + TypeScript SPA  ──(HTTPS / JSON + JWT Bearer)──▶  FastAPI Backend  ──(SQLAlchemy 2.x ORM / ACID Tx)──▶  PostgreSQL 16
   (frontend/)                                               (backend/app/)                                        (Docker / DB)
```

| Tier | Responsibilities |
| --- | --- |
| **React Frontend (`frontend/`)** | Renders responsive views, manages client auth state and routing, validates form inputs for immediate UX feedback, and communicates with the REST API via Axios. Never trusted for inventory or security enforcement. |
| **FastAPI Backend (`backend/app/`)** | Validates HTTP payloads with Pydantic v2, authenticates/authorizes callers via JWT dependencies, executes business rules inside transaction boundaries, and returns consistent HTTP status codes and JSON responses. |
| **SQLAlchemy 2.x (`backend/app/database/`, `models/`, `repositories/`)** | Maps Python domain entities to PostgreSQL tables, issues parameterized SQL queries, manages connection pooling and transaction commits/rollbacks, and drives Alembic schema migrations. |
| **PostgreSQL (`docker-compose.yml`)** | Provides ACID durability, unique/foreign-key/check constraints, indexed search queries, and row-level locking (`SELECT ... FOR UPDATE`) to serialize concurrent inventory updates. |

---

## B. Backend Layer Responsibilities

Using the Phase 0 directory layout under `backend/app/`:

| Directory / File | Responsibility | What Does **Not** Belong Here |
| --- | --- | --- |
| `api/routes/` | Thin HTTP endpoints: parse path/query/body via Pydantic, inject `db` and `current_user`, call a service, map domain exceptions to HTTP status codes. | Direct SQL queries, raw password hashing, or multi-step business rules. |
| `schemas/` | Pydantic v2 request/response DTOs and input validation rules (e.g., `tickets >= 1`, valid email, non-negative price). | ORM models or database sessions. |
| `services/` | Core business logic and transaction orchestration (booking, cancellation, event rules, auth flows). Coordinates repositories and enforces domain invariants. | FastAPI `Request`/`Response` objects or HTTP status codes. |
| `repositories/` | Focused data-access functions/classes per aggregate (`UserRepository`, `EventRepository`, `BookingRepository`) executing SQLAlchemy queries and row locks (`with_for_update()`). | HTTP logic, JWT creation, or multi-aggregate business orchestration. |
| `models/` | SQLAlchemy 2.0 ORM table definitions, relationships, indexes, and table-level `CheckConstraint` / `UniqueConstraint` declarations. | Business workflows or Pydantic schemas. |
| `database/` | Engine creation, `DeclarativeBase` (`base.py`), `SessionLocal` factory, and `get_db` dependency (`session.py`). | Feature-specific queries or models. |
| `core/` | Application settings (`config.py`), password hashing & JWT utilities (`security.py`), and domain exceptions (`exceptions.py` in later phases). | Route handlers or ORM queries. |

### Avoiding Unnecessary Abstractions
Repositories will remain thin, concrete, and typed directly against SQLAlchemy `Session` (no generic `BaseRepository[T]` meta-layer or unit-of-work wrapper around SQLAlchemy's already built-in `Session` unit-of-work). Services manage the transaction boundary (`commit`/`rollback`) across repositories when an operation spans multiple tables (e.g., updating `Event` seats and inserting a `Booking`).

---

## C. Database Design

All timestamps are stored as `TIMESTAMP WITH TIME ZONE` (`DateTime(timezone=True)`) in **UTC**. All monetary values use `NUMERIC(10, 2)` (`Decimal`) to avoid binary floating-point rounding errors.

### Entity 1: `users` (`User`)

| Field | SQL Type | Null | Constraints / Index | Default | Validation / Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` (or `SERIAL`) | NO | Primary Key | Auto-increment | Surrogate integer PK **[Implementation Decision]** |
| `name` | `VARCHAR(120)` | NO | — | — | Stripped non-empty string (1–120 chars) |
| `email` | `VARCHAR(255)` | NO | `UNIQUE`, Indexed (`ix_users_email`) | — | Valid email, normalized lowercase |
| `hashed_password` | `VARCHAR(255)` | NO | — | — | Argon2 hash produced by `pwdlib` |
| `role` | `VARCHAR(20)` | NO | `CHECK (role IN ('customer', 'admin'))` | `'customer'` | Never settable to `'admin'` from public register |
| `created_at` | `TIMESTAMPTZ` | NO | — | `now()` (UTC) | Server-generated UTC timestamp |

### Entity 2: `events` (`Event`)

| Field | SQL Type | Null | Constraints / Index | Default | Validation / Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | NO | Primary Key | Auto-increment | Surrogate integer PK |
| `event_code` | `VARCHAR(50)` | NO | `UNIQUE`, Indexed (`ix_events_event_code`) | — | Unique human/business code (e.g., `EVT-2026-001`) |
| `name` | `VARCHAR(200)` | NO | Indexed (`ix_events_name`) | — | Non-empty event title |
| `venue` | `VARCHAR(200)` | NO | Indexed (`ix_events_venue`) | — | Non-empty venue name/location |
| `category` | `VARCHAR(100)` | NO | Indexed (`ix_events_category`) | — | Non-empty category (e.g., `Music`, `Tech`) |
| `event_datetime` | `TIMESTAMPTZ` | NO | Indexed (`ix_events_event_datetime`) | — | Stored in UTC; must be valid datetime |
| `ticket_price` | `NUMERIC(10, 2)` | NO | `CHECK (ticket_price >= 0)` | — | `Decimal`, non-negative |
| `available_seats` | `INTEGER` | NO | `CHECK (available_seats >= 0)` | — | Non-negative integer; DB rejects negative stock |
| `created_at` | `TIMESTAMPTZ` | NO | — | `now()` (UTC) | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | NO | — | `now()` (UTC) | Auto-updated on modification |

### Entity 3: `bookings` (`Booking`)

| Field | SQL Type | Null | Constraints / Index | Default | Validation / Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | NO | Primary Key | Auto-increment | Surrogate integer PK |
| `user_id` | `INTEGER` | NO | `FK -> users.id` (`ON DELETE RESTRICT`), Indexed (`ix_bookings_user_id`) | — | Customer who made the booking |
| `event_id` | `INTEGER` | NO | `FK -> events.id` (`ON DELETE RESTRICT`), Indexed (`ix_bookings_event_id`) | — | Target event |
| `tickets` | `INTEGER` | NO | `CHECK (tickets >= 1)` | — | Positive integer (`>= 1`) |
| `unit_price` **[Confirmed Decision]** | `NUMERIC(10, 2)` | NO | `CHECK (unit_price >= 0)` | — | Snapshot of `event.ticket_price` at booking time stored alongside `total_price` |
| `total_price` | `NUMERIC(10, 2)` | NO | `CHECK (total_price >= 0)` | — | `unit_price * tickets` computed server-side at booking time |
| `booking_datetime` | `TIMESTAMPTZ` | NO | — | `now()` (UTC) | UTC timestamp when booking was created |
| `status` | `VARCHAR(20)` | NO | `CHECK (status IN ('CONFIRMED', 'CANCELLED'))` | `'CONFIRMED'` | Lifecycle status |

> **[Validation Note vs. Proposed Fields]:** All proposed fields from the assignment (`User`, `Event`, `Booking`) are preserved. As confirmed, `Booking` stores both `unit_price` and `total_price` (`unit_price * tickets`) as booking-time price snapshots so both per-ticket and total amounts remain auditable if an admin later edits `events.ticket_price`. `ON DELETE RESTRICT` on `bookings.event_id` enforces the `409 Conflict` guard against deleting events that have existing bookings.

### Relationships & ER Diagram

- One `User` can have zero, one, or many `Booking` records (`1:N`).
- One `Event` can have zero, one, or many `Booking` records (`1:N`).
- Each `Booking` belongs to exactly one `User` and exactly one `Event`.

```mermaid
erDiagram
    USERS {
        int id PK
        string name
        string email UK
        string hashed_password
        string role
        timestamptz created_at
    }
    EVENTS {
        int id PK
        string event_code UK
        string name
        string venue
        string category
        timestamptz event_datetime
        numeric ticket_price
        int available_seats
        timestamptz created_at
        timestamptz updated_at
    }
    BOOKINGS {
        int id PK
        int user_id FK
        int event_id FK
        int tickets
        numeric unit_price
        numeric total_price
        timestamptz booking_datetime
        string status
    }

    USERS ||--o{ BOOKINGS : "places"
    EVENTS ||--o{ BOOKINGS : "receives"
```

---

## D. Authentication & Authorization Design

1. **Registration (`POST /api/auth/register`):**
   - Validates `name`, `email`, and `password` via Pydantic v2.
   - Normalizes email (`strip().lower()`).
   - Checks if email exists; if so, raises duplicate-email error (`409 Conflict`).
   - Hashes password using Argon2id (`pwdlib.PasswordHash.recommended()`).
   - Saves user with `role="customer"`.
2. **Login (`POST /api/auth/login`):**
   - Looks up user by normalized `email`.
   - Verifies plaintext password against `user.hashed_password` using `password_hasher.verify(...)`.
   - On failure (unknown email or wrong password), returns `401 Unauthorized`.
   - On success, signs a JWT with `PyJWT` (`HS256`, `JWT_SECRET_KEY`) containing `sub` (stringified `user.id`), `iat`, and `exp` (`now + ACCESS_TOKEN_EXPIRE_MINUTES`) — omitting `role` so database lookups remain authoritative.
3. **Token Validation & Current-User Dependency:**
   - `get_current_user` extracts the bearer token using `HTTPBearer` (`backend/app/core/security.py`), decodes and validates signature/expiry via `PyJWT`, loads the user from PostgreSQL by `sub`, and raises `401 Unauthorized` if missing, malformed, expired, or user no longer exists.
4. **Current-User Profile Endpoint (`GET /api/auth/me`):**
   - Reuses `get_current_user()` and `UserResponse` directly so the frontend can retrieve current profile and database `role` (`customer` / `admin`) on login or reload.
5. **Role-Based Authorization (`require_admin`):**
   - Depends on `get_current_user`. If `current_user.role != "admin"`, raises `403 Forbidden`.

### Authentication vs. Authorization (Eventra Example)
- **Authentication (`401 Unauthorized`):** *"Who are you?"* — A visitor tries to call `POST /api/events/1/book` without a `Bearer` token (or with an expired/tampered token). The server cannot verify their identity and rejects the request with `401`.
- **Authorization (`403 Forbidden`):** *"You are verified, but are you allowed to do this?"* — An authenticated `customer` sends a valid JWT to `POST /api/events` or tries to cancel another user's booking via `POST /api/bookings/99/cancel`. Identity is proven, but permission is denied with `403`.

---

## E. Booking & Cancellation Transaction Design (CRITICAL)

### Scenario: Last-Seat Race Condition
An event (`id = 10`) has `available_seats = 1`. Customer A and Customer B submit `POST /api/events/10/book` with `{"tickets": 1}` at virtually the same millisecond.

### Evaluated Approaches

| Strategy | Mechanism | Verdict |
| --- | --- | --- |
| **1. Pessimistic Row-Level Locking (`SELECT ... FOR UPDATE`)** *(Selected)* | Locks the target `events` row inside the transaction (`SELECT * FROM events WHERE id = :id FOR UPDATE`) before reading `available_seats`, `event_datetime`, and `ticket_price`. | **Selected.** Cleanly serializes concurrent attempts for the same event row, allows inspecting start time and current `ticket_price` on a guaranteed-fresh row before deducting seats and inserting the `bookings` row, and leaves non-competing events unblocked. |
| **2. Atomic Conditional `UPDATE`** | Executes `UPDATE events SET available_seats = available_seats - :n WHERE id = :id AND available_seats >= :n AND event_datetime > now() RETURNING ticket_price`. | **Alternative.** Also race-safe and slightly higher throughput under extreme contention, but separating "event not found (`404`)" vs "already started (`400/409`)" vs "sold out (`409`)" requires an extra query when 0 rows match. |

> **Why `SELECT ... FOR UPDATE` fits Eventra best:** It gives crystal-clear domain error reporting (`404` vs `409 Sold Out` vs `400/409 Event Started`), reads the exact booking-time `ticket_price` from the locked row, and avoids lost updates—all within a single SQLAlchemy transaction. As a database-level safety net, `CHECK (available_seats >= 0)` guarantees inventory can never become negative under any circumstance.

### Step-by-Step Booking Transaction Flow

```text
Request A (tickets=1)                    PostgreSQL (events id=10, seats=1)        Request B (tickets=1)
        │                                               │                                  │
        ├─ BEGIN                                        │                                  ├─ BEGIN
        ├─ SELECT ... FROM events WHERE id=10 FOR UPDATE┤                                  ├─ SELECT ... FROM events WHERE id=10 FOR UPDATE
        │  [Acquires row lock on event 10]              │                                  │  [BLOCKS waiting for row lock on event 10]
        ├─ Check: found? event_datetime > now(UTC)?     │                                  │
        ├─ Check: available_seats (1) >= tickets (1)    │                                  │
        ├─ Compute: total_price = ticket_price * 1      │                                  │
        ├─ UPDATE events SET available_seats = 0        │                                  │
        ├─ INSERT INTO bookings (CONFIRMED, unit_price, total_price)│                                  │
        ├─ COMMIT ─────────────────────────────────────▶│ [Releases row lock]              │
        │◀─ 201 Created                                 │                                  │
                                                        ├─ [Unblocks, reads committed row]─┤
                                                        │  now sees available_seats = 0    │
                                                        ├─ Check: available_seats (0) >= 1 ─▶ FAILS!
                                                        ├─ ROLLBACK (no changes persisted) │
                                                        │                                  ├─▶ 409 Conflict (Insufficient seats)
```

- **When seat count changes:** Inside the existing autobegin SQLAlchemy transaction (after `get_current_user()` resolves the caller), `get_by_id_for_update()` executes `SELECT ... FOR UPDATE` with `populate_existing=True` so locked attributes reflect the latest committed PostgreSQL state; `event.available_seats` is decremented immediately before inserting the `bookings` row, and uncommitted changes remain invisible to other transactions.
- **Rollback on failure:** Early domain checks (`404`/`409`) and any `SQLAlchemyError` during `db.commit()` explicitly execute `db.rollback()`, restoring `available_seats`, discarding staged `Booking` inserts, and releasing the row lock immediately.
- **No reliance on frontend validation:** Frontend disables "Book" when `available_seats === 0` for UX only; the backend and PostgreSQL enforce all invariants.

### Atomic Cancellation Transaction Flow

1. Operate inside the existing SQLAlchemy `autobegin` transaction (already opened by `get_current_user()`).
2. Lock the `bookings` row first via `booking_repository.get_by_id_for_update()` (`SELECT ... FROM bookings WHERE id = :booking_id FOR UPDATE`, `populate_existing=True`, without loading `booking.event`). If missing, roll back and return `404 Not Found` (`"Booking not found."`).
3. Validate ownership: `booking.user_id == current_user.id`. If not, roll back and return `403 Forbidden` (`"You are not authorized to cancel this booking."`).
4. Validate status: `booking.status == "CONFIRMED"`. If not (`"CANCELLED"`), roll back and return `409 Conflict` (`"Booking is already cancelled."`).
5. Lock the associated `events` row second via `event_repository.get_by_id_for_update(db, booking.event_id)` (`SELECT ... FROM events WHERE id = :event_id FOR UPDATE`, `populate_existing=True`).
   - *Deadlock prevention note:* Locking `bookings` before `events` is used consistently everywhere cancellations occur (while booking creation and seat addition only lock `events` and insert a brand-new `bookings` row, so no lock-order cycle can occur).
6. Validate start time using timezone-aware UTC: `event.event_datetime <= datetime.now(UTC)` rolls back and returns `409 Conflict` (`"Event has already started."`).
7. Mutate atomically:
   - `event.available_seats += booking.tickets`
   - `booking.status = "CANCELLED"`
8. Commit via `_commit_and_refresh_booking()` (rolling back both mutations on any `SQLAlchemyError`) and return `200 OK` with updated `BookingResponse`.
9. **Concurrent duplicate cancellation:** If two `POST /cancel` requests arrive concurrently for the same booking, Request B blocks on `bookings ... FOR UPDATE`, wakes up after Request A commits `status = 'CANCELLED'`, refreshes `booking` via `populate_existing=True`, fails Step 4 (`status != 'CONFIRMED'`), rolls back, and returns `409 Conflict` — guaranteeing seats are restored **exactly once**.

### Atomic Admin Seat-Addition Flow (`POST /api/events/{event_id}/seats`)

1. Validate `seats_to_add` via `AddSeatsRequest` (strict positive integer `>= 1`).
2. Inside the SQLAlchemy session transaction, lock the target event row (`SELECT ... FROM events WHERE id = :event_id FOR UPDATE`). If missing, roll back and return `404 Not Found`.
3. Verify `event.available_seats + seats_to_add <= 2_147_483_647` (PostgreSQL 32-bit `INTEGER` max). If exceeded, roll back and return `409 Conflict`.
4. Increment `event.available_seats += seats_to_add` and commit atomically (rolling back on any `SQLAlchemyError`). Concurrent admin requests serialize on the row lock so no seat additions are lost.

---

## F. Search Design

Both `GET /api/events` and `GET /api/events/search` translate optional query parameters directly into composable SQLAlchemy `WHERE` predicates executed inside PostgreSQL (never loading all rows into Python memory), always restricting results to upcoming events (`Event.event_datetime > now(UTC)`):

| Query Parameter | SQL / SQLAlchemy Strategy |
| --- | --- |
| `name` | `Event.name.ilike(f"%{name.strip()}%")` |
| `venue` | `Event.venue.ilike(f"%{venue.strip()}%")` |
| `category` | `func.lower(Event.category) == category.strip().lower()` |
| `start_date` / `end_date` | `Event.event_datetime >= start_date`, `Event.event_datetime <= end_date` (timezone-aware, normalized to UTC) |
| `min_price` / `max_price` | `Event.ticket_price >= min_price`, `Event.ticket_price <= max_price` (`Decimal`) |
| `limit` / `offset` **[Implementation Decision]** | Optional pagination (`limit` default `20`, range `1..100`; `offset` default `0`, `>= 0`) ordered deterministically by `(Event.event_datetime.asc(), Event.id.asc())`. |

Single-event detail lookup (`GET /api/events/{event_id}`) queries PostgreSQL directly via `event_repository.get_by_id()` and is registered after `/search` in `app/api/routes/events.py` so `/api/events/search` is never captured as an `event_id`.

---

## G. Frontend Architecture

Mapped to `frontend/src/`:

| Folder | Responsibility |
| --- | --- |
| `pages/` | Route-level views (`HomePage`, `LoginPage`, `RegisterPage`, `EventsPage`, `MyBookingsPage`, `AdminEventsPage`). |
| `components/` | Reusable presentational/interactive UI units (`EventCard`, `SearchFilterBar`, `BookingModal`, `BookingCard`, `EventFormModal`, `ProtectedRoute`, `AdminRoute`). |
| `context/` | `AuthContext` storing decoded user state, JWT token persistence, login/logout helpers, and role flags (`isAdmin`). |
| `hooks/` | Custom stateful hooks (`useAuth`, `useEvents`, `useBookings`) encapsulating loading/error states and API calls. |
| `services/` | Domain-organized Axios API clients (`api.ts`, `authService.ts`, `eventService.ts`, `bookingService.ts`). |
| `types/` | Shared TypeScript interfaces matching backend schemas (`User`, `Event`, `Booking`, `ApiError`). |
| `utils/` | Pure formatting and client-side validation helpers (currency formatting, UTC-to-local date display, positive integer checks). |

### User Flows
- **Customer Flow:** Browse/search upcoming events → Register or Log In → Select event & integer ticket quantity → Confirm booking (`POST /api/events/:id/book`) → View confirmation & updated seat count → Visit `My Bookings` (`GET /api/bookings/me`) → Cancel eligible future booking (`POST /api/bookings/:id/cancel`).
- **Admin Flow:** Log In with admin account → Access Admin Event Dashboard → Create event, edit details, delete event (if no bookings), or add seats (`POST /api/events/{event_id}/seats` with `{"seats_to_add": ...}`) → Changes immediately reflect in the event catalog.

---

## H. Engineering Decision Log

| Area | Selected Choice | Why Selected | Alternative Considered | Why Not Selected | Trade-off |
| --- | --- | --- | --- | --- | --- |
| **Database** | PostgreSQL 16 | Strict ACID, `NUMERIC`, `TIMESTAMPTZ`, `CHECK` constraints, and true row-level locking (`FOR UPDATE`). | SQLite | Weak concurrency (database-level write lock) and lacks production parity for locking/types. | Requires Docker or local Postgres service to run tests/dev. |
| **ORM / Migrations** | SQLAlchemy 2.x + Alembic | Mature typed ORM (`Mapped[]`), explicit transaction control, clean `with_for_update()`, versioned migrations. | Raw `psycopg2` SQL | Boilerplate mapping and manual migration tracking. | Slight learning curve for 2.0 session/async vs sync patterns. |
| **Transactions** | Explicit service-level transaction boundaries | Multi-step mutations (deduct seats + insert booking) succeed or fail atomically. | Auto-commit per query | Risks partial writes (seats deducted without booking record). | Developers must keep transaction scope short. |
| **Concurrency Control** | `SELECT ... FOR UPDATE` row locking | Serializes competing transactions per event row; gives precise `404` vs `409` feedback while reading fresh `ticket_price`. | Atomic `UPDATE ... WHERE available_seats >= N` | Harder to distinguish "not found" vs "sold out" vs "started" in one statement without extra queries. | Brief row lock wait under high contention on a single hot event. |
| **Authentication** | Stateless JWT (`PyJWT`, HS256) | Fits decoupled React SPA + FastAPI API cleanly with zero server session store. | Server-side session cookies | Requires sticky/shared session store and CSRF management. | Cannot revoke individual tokens before expiry without adding a denylist. |
| **Password Hashing** | Argon2 (`pwdlib[argon2]`) | Memory-hard OWASP-recommended hash; avoids `passlib` Python 3.11+ issues. | `bcrypt` via `passlib` | `passlib` is unmaintained and triggers warnings on modern Python. | Slightly higher CPU/RAM per login (desirable security trade-off). |
| **Backend Architecture** | Layered (`routes → schemas → services → repositories → models`) | Matches SOLID (SRP, DIP), isolates business logic for unit testing, keeps routes thin. | Putting SQL/logic directly in FastAPI routes | Tightly couples HTTP and SQL, making unit tests and concurrency reuse messy. | Slightly more files for simple CRUD endpoints. |
| **Development Process** | Strict TDD (Red → Green → Refactor) | Prevents regressions, drives modular interfaces, proves every invariant with a failing test first. | Test-after development | Encourages coupled code and skipped edge cases. | Slower initial feature kickoff, much faster debugging later. |
| **Frontend Testing** | Vitest + React Testing Library | Fast Vite-native runner, tests DOM accessibility & user behavior rather than internal component state. | Enzyme / implementation-detail snapshots | Brittle tests tied to React internals. | Requires mocking Axios/network responses for component isolation. |
