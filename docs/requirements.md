# Eventra — Requirements Specification

> **Document Purpose:** This document captures all requirements for **Eventra** (Event Ticket Booking System), classifying mandatory Incubyte assessment requirements separately from engineering implementation decisions made to keep the system secure, consistent, and testable.

---

## 1. Assignment Requirement Classification

Every requirement derived from the assignment specification is categorized below. Items marked **[Requirement]** are mandated by the assignment; items marked **[Implementation Decision]** are engineering choices made where the assignment leaves behavior open.

| Category | Extracted Items |
| --- | --- |
| **1. Mandatory Functional** | User registration & login; role-based event CRUD & seat top-up; event listing & multi-criteria search; ticket booking with price snapshot; personal booking history; booking cancellation with seat restoration. **[Requirement]** |
| **2. Mandatory Non-Functional** | Concurrency-safe inventory updates; ACID transaction integrity; secure password hashing & stateless JWT auth; clear HTTP error semantics; responsive UI; maintainable layered codebase. **[Requirement]** |
| **3. Authentication** | `POST /api/auth/register`, `POST /api/auth/login`, and `GET /api/auth/me`; Argon2 password hashing; JWT bearer token issuance and validation on protected routes. **[Requirement]** |
| **4. Authorization** | Two distinct roles (`customer`, `admin`); only `admin` can create, update, delete, or add seats to events; only authenticated users can access protected routes; customers can view/cancel only their own bookings. **[Requirement]** Public self-registration always assigns `customer`; admins are provisioned via seed/CLI rather than self-registration. **[Implementation Decision]** |
| **5. Event Management** | `POST /api/events`, `GET /api/events`, `GET /api/events/search`, `GET /api/events/{event_id}`, `PUT /api/events/:id`, `DELETE /api/events/:id`, `POST /api/events/{event_id}/seats`; unique `event_code`; non-negative prices and seat counts. **[Requirement]** Public read access on `GET /api/events`, `GET /api/events/search`, and `GET /api/events/{event_id}` so visitors can browse and inspect events before signing in. **[Implementation Decision]** |
| **6. Booking** | `POST /api/events/{event_id}/book`; strict integer `tickets >= 1`; `tickets <= available_seats`; event must not have started; record user, event, quantity, booking-time `unit_price` and `total_price`, UTC timestamp, and status; rejected booking must never alter `available_seats`. **[Requirement + Confirmed Decision on `unit_price`]** |
| **7. Cancellation** | `GET /api/bookings/me`, `POST /api/bookings/{booking_id}/cancel`; owner-only cancellation; must occur before event starts; idempotency protection (cannot cancel twice); restore seats exactly once; cancelled booking stays visible in history. **[Requirement]** |
| **8. Frontend** | React + TypeScript + Vite + Tailwind CSS + React Router + Axios + Lucide React; responsive UI for authentication, event browsing/search, booking, booking history/cancellation, and admin event management. **[Requirement]** |
| **9. Database** | PostgreSQL with SQLAlchemy 2.x and Alembic migrations; `User`, `Event`, and `Booking` entities; `Decimal`/`Numeric` for currency; UTC timestamps; unique `email` and `event_code`; foreign keys, indexes, and `CHECK` constraints. **[Requirement]** |
| **10. Testing & TDD** | Strict Red → Green → Refactor workflow; Pytest + HTTPX for backend unit/integration/concurrency tests; Vitest + React Testing Library for frontend component tests; isolated test database. **[Requirement]** |
| **11. Git & AI Transparency** | Incremental, authentic Git commit history reflecting TDD steps; `Co-authored-by` trailer on AI-assisted commits; unedited AI conversation exports preserved in `prompts/`. **[Requirement]** |
| **12. Deliverables & Submission** | Working full-stack repository, clean architecture docs, automated test suite, CI workflow, `README.md`, screenshots in `screenshots/`, and prompt exports in `prompts/`. **[Requirement]** |

---

## A. Project Overview

- **Project Name:** Eventra — Event Ticket Booking System.
- **Objective:** Build a reliable, test-driven full-stack ticket booking platform where administrators publish and manage events and customers discover events, book tickets safely under concurrent demand, and manage or cancel their bookings.
- **Problem Being Solved:** Ticket booking systems suffer from race conditions (overselling the last seat when multiple users book simultaneously), stale pricing bugs if ticket prices change after booking, and double-restoration bugs during duplicate cancellations. Eventra solves these problems through database-backed transactions, row-level locking, and strict domain invariants verified by automated tests.
- **Intended Users:**
  - **Customers:** Browse/search upcoming events, register/log in, book available tickets, view personal booking history, and cancel eligible bookings before an event starts.
  - **Administrators (`admin`):** Create, update, and delete events, and replenish available seats for existing events.
- **Application Scope:** Covers authentication, role-based authorization, event catalog & multi-filter search, concurrency-safe booking, booking history, and cancellation across a FastAPI + PostgreSQL backend and a React + TypeScript frontend.

---

## B. User Roles and Permissions

| Capability | Unauthenticated Visitor | Customer (`customer`) | Administrator (`admin`) |
| --- | --- | --- | --- |
| Check service health (`GET /api/health`) | Allowed | Allowed | Allowed |
| Register (`POST /api/auth/register`) & Login (`POST /api/auth/login`) | Allowed | Allowed | Allowed |
| Get current user profile (`GET /api/auth/me`) | Denied (`401`) | Allowed (own profile) | Allowed (own profile) |
| Browse, search, & view event details (`GET /api/events`, `/search`, `/{event_id}`) **[Implementation Decision: public read]** | Allowed | Allowed | Allowed |
| Book tickets (`POST /api/events/{event_id}/book`) | Denied (`401`) | Allowed | Allowed *(if authenticated)* |
| View own bookings (`GET /api/bookings/me`) | Denied (`401`) | Allowed (own only) | Allowed (own only) |
| Cancel own booking (`POST /api/bookings/{booking_id}/cancel`) | Denied (`401`) | Allowed (own only) | Allowed (own only) |
| Create / Update / Delete / Add seats to events | Denied (`401`) | Denied (`403`) | Allowed |

> **[Implementation Decision — Admin Provisioning]:** Self-registration (`POST /api/auth/register`) always creates users with `role = "customer"` and ignores or rejects any client-supplied role escalation. Admin accounts are provisioned via a controlled seed script or database migration.

---

## C. Functional Requirements

> Note: `GET /api/health` is already implemented from Phase 0 setup verification and remains unchanged.

### 1. Authentication

#### `POST /api/auth/register`
- **Purpose:** Register a new customer account.
- **Access:** Public (unauthenticated).
- **Inputs:** `name` (non-empty string), `email` (valid email format, unique), `password` (plain-text password meeting minimum length policy, e.g., ≥ 8 characters **[Implementation Decision]**).
- **Expected Outcome:** Hashes password with Argon2, persists user with `role = "customer"`, and returns `201 Created` with sanitized user profile (`id`, `name`, `email`, `role`, `created_at` — never `hashed_password`).
- **Business Rules:** Email must be unique (`409 Conflict` if already registered); email normalized (trimmed/lowercased **[Implementation Decision]**).

#### `POST /api/auth/login`
- **Purpose:** Authenticate an existing user and issue a JWT access token.
- **Access:** Public (unauthenticated).
- **Inputs:** `email`, `password`.
- **Expected Outcome:** Verifies password against stored Argon2 hash; returns `200 OK` with `access_token` and `token_type` (`"bearer"`).
- **Business Rules:** Invalid email or password returns `401 Unauthorized` without leaking which field was wrong.

#### `GET /api/auth/me`
- **Purpose:** Retrieve the currently authenticated user's profile (including authoritative database `role`).
- **Access:** Authenticated users (`401` if unauthenticated or user no longer exists).
- **Inputs:** `Authorization: Bearer <jwt>` resolved via `get_current_user()`.
- **Expected Outcome:** Returns `200 OK` with `UserResponse` (`id`, `name`, `email`, `role`, `created_at` — never `hashed_password`); ignores any client-supplied query parameters.

### 2. Event Management

#### `POST /api/events`
- **Purpose:** Create a new event listing.
- **Access:** Authenticated `admin` only (`401` if unauthenticated, `403` if `customer`).
- **Inputs:** `event_code` (unique string), `name`, `venue`, `category`, `event_datetime` (UTC ISO-8601 datetime), `ticket_price` (decimal ≥ 0), `available_seats` (integer ≥ 0).
- **Expected Outcome:** Persists event and returns `201 Created` with full event payload.
- **Business Rules:** Duplicate `event_code` returns `409 Conflict`; invalid prices/seats/missing fields return `422 Unprocessable Entity`.

#### `GET /api/events`
- **Purpose:** List and filter upcoming events using database-level queries ordered deterministically.
- **Access:** Public read **[Implementation Decision]**.
- **Inputs (all optional query params):** `name` (partial, case-insensitive), `venue` (partial, case-insensitive), `category` (exact, case-insensitive), `start_date`, `end_date` (timezone-aware ISO-8601 normalized to UTC), `min_price`, `max_price` (decimal `>= 0`), plus pagination `limit` (`1..100`, default `20`) and `offset` (`>= 0`, default `0`) **[Implementation Decision]**.
- **Expected Outcome:** Returns `200 OK` with upcoming events (`event_datetime > now(UTC)`) matching any supplied filters in deterministic chronological order (`event_datetime ASC, id ASC`); returns `[]` when no events match.
- **Business Rules:** Past events are excluded; invalid ranges (`min_price > max_price`, `start_date > end_date`), timezone-naive dates, negative prices, or invalid pagination bounds return `422 Unprocessable Entity`.

#### `GET /api/events/search`
- **Purpose:** Search and filter upcoming events at the database level (shares the same filter, UTC, ordering, and pagination contract as `GET /api/events`).
- **Access:** Public read **[Implementation Decision]**.
- **Inputs (all optional query params):** `name` (partial, case-insensitive), `venue` (partial, case-insensitive), `category` (exact, case-insensitive), `start_date`, `end_date` (timezone-aware ISO-8601 normalized to UTC), `min_price`, `max_price` (decimal `>= 0`), plus pagination `limit` (`1..100`, default `20`) and `offset` (`>= 0`, default `0`) **[Implementation Decision]**.
- **Expected Outcome:** Returns `200 OK` with matching upcoming events (`event_datetime > now(UTC)`) in deterministic chronological order (`event_datetime ASC, id ASC`); returns `[]` when no events match.
- **Business Rules:** Invalid filter ranges (e.g., `min_price > max_price`, `start_date > end_date`), timezone-naive datetimes, negative prices, or out-of-range pagination values return `422 Unprocessable Entity`.

#### `GET /api/events/{event_id}`
- **Purpose:** Retrieve complete details for a single event directly by ID.
- **Access:** Public read **[Implementation Decision]**.
- **Inputs:** Path `event_id` (integer).
- **Expected Outcome:** Returns `200 OK` with `EventResponse` for existing events (upcoming or past), or `404 Not Found` (`"Event not found."`) when missing; registered after `/search` so `/api/events/search` is unaffected.
- **Purpose:** Update details of an existing event.
- **Access:** Authenticated `admin` only (`401` / `403`).
- **Inputs:** Path `id`; updatable event fields (`event_code`, `name`, `venue`, `category`, `event_datetime`, `ticket_price`, `available_seats`).
- **Expected Outcome:** Returns `200 OK` with updated event (`updated_at` refreshed).
- **Business Rules:** Returns `404 Not Found` if event does not exist; `409 Conflict` if updating `event_code` to one already used by another event; changing `ticket_price` does not retroactively alter existing bookings.

#### `DELETE /api/events/:id`
- **Purpose:** Remove an event.
- **Access:** Authenticated `admin` only (`401` / `403`).
- **Inputs:** Path `id`.
- **Expected Outcome:** Deletes the event and returns `204 No Content`.
- **Business Rules:** Returns `404 Not Found` if event does not exist. **[Confirmed Decision — Deletion Guard]:** If the event has existing bookings, deletion is blocked with `409 Conflict` to preserve customer booking history and audit integrity (rather than silently erasing historical bookings).

#### `POST /api/events/{event_id}/seats`
- **Purpose:** Add additional seats to an existing event's available inventory atomically.
- **Access:** Authenticated `admin` only (`401` if unauthenticated, `403` if `customer`).
- **Inputs:** Path `event_id`; JSON body `{"seats_to_add": 50}` (`seats_to_add` strict positive integer `>= 1`).
- **Expected Outcome:** Acquires a PostgreSQL `SELECT ... FOR UPDATE` row lock on the target event, atomically increments `available_seats` by `seats_to_add` without modifying price, code, or dates, and returns `200 OK` with the updated event.
- **Business Rules:** `seats_to_add <= 0`, floats, booleans, or non-integer strings are rejected (`422 Unprocessable Entity`); non-existent event returns `404 Not Found`; resulting seat counts exceeding PostgreSQL integer limits return `409 Conflict`; database errors roll back cleanly.

### 3. Booking & Cancellation

#### `POST /api/events/{event_id}/book`
- **Purpose:** Book one or more tickets for an event in a concurrency-safe transaction.
- **Access:** Authenticated users (`401` if unauthenticated).
- **Inputs:** Path `event_id`; body `tickets` (strict integer ≥ 1, `ConfigDict(extra="forbid")`).
- **Expected Outcome:** Atomically verifies availability and start time, deducts `tickets` from `available_seats`, snapshots `unit_price = event.ticket_price` and `total_price = unit_price * tickets`, creates a `CONFIRMED` booking, and returns `201 Created`.
- **Business Rules:** Enforces Rules 4–9; any failure rolls back cleanly without changing `available_seats`.

#### `GET /api/bookings/me`
- **Purpose:** Retrieve the authenticated user's booking history (both `CONFIRMED` and `CANCELLED` bookings).
- **Access:** Authenticated users (`401` if unauthenticated).
- **Inputs:** Authenticated user derived from JWT (`sub` claim); no pagination parameters.
- **Expected Outcome:** Returns `200 OK` with list of the user's bookings ordered newest first `(booking_datetime DESC, id DESC)`, including nested `event` summary details for display.

#### `POST /api/bookings/{booking_id}/cancel`
- **Purpose:** Cancel an existing confirmed booking and restore its seats once.
- **Access:** Authenticated booking owner (`401` if unauthenticated, `403` if booking belongs to another user or admin).
- **Inputs:** Path `booking_id`.
- **Expected Outcome:** Locks booking then event (`SELECT ... FOR UPDATE`), marks booking `CANCELLED`, restores `booking.tickets` to `event.available_seats` in a single atomic transaction, and returns `200 OK` with the updated booking.
- **Business Rules:** Enforces Rules 11–14; returns `404` (`"Booking not found."`), `403` (`"You are not authorized to cancel this booking."`), or `409` (`"Booking is already cancelled."` / `"Event has already started."` at `event_datetime <= now(UTC)`).

---

## D. Business Rules

1. **Unique Event Codes:** Every event must have a globally unique `event_code`.
2. **Admin-Only Event Mutations:** Only authenticated users with role `admin` may create, update, delete, or add seats to events.
3. **Authentication Gate:** Only authenticated users with a valid, non-expired JWT can invoke protected endpoints (`book`, `bookings/me`, `cancel`, and admin event mutations).
4. **Positive Integer Ticket Quantities:** Requested `tickets` on booking (and `seats_to_add` on `POST /api/events/{event_id}/seats`) must be a strict integer `>= 1` (reject `0`, negative numbers, booleans, and fractional values).
5. **Inventory Ceiling:** Requested `tickets` must not exceed the event's current `available_seats`.
6. **Atomic Failure Guarantee:** Any rejected or failed booking attempt must leave `available_seats` completely unchanged.
7. **Pre-Start Booking Window:** Events whose `event_datetime <= current UTC time` cannot be booked.
8. **Complete Booking Audit Record:** Every successful booking must persist `user_id`, `event_id`, `tickets`, `unit_price` **[Confirmed Decision]**, `total_price`, `booking_datetime` (UTC), and `status` (`CONFIRMED`).
9. **Booking-Time Price Snapshot:** `unit_price` and `total_price` (`unit_price * tickets`) must be captured using the event's `ticket_price` at the exact time of booking (`Decimal`), immune to later admin price edits.
10. **Personal Booking Visibility:** Customers can view their own bookings (`GET /api/bookings/me`), including cancelled bookings.
11. **Owner-Only Cancellation:** Only the user who owns a booking (`booking.user_id == current_user.id`) may cancel it (even another user or admin cannot cancel someone else's booking via this endpoint).
12. **Pre-Start Cancellation Window:** Cancellation is only permitted before the event starts (`event_datetime > current UTC time`).
13. **No Duplicate Cancellations:** A booking whose status is already `CANCELLED` cannot be cancelled a second time.
14. **Exact-Once Seat Restoration:** A successful cancellation must restore `booking.tickets` to `event.available_seats` exactly once within the same database transaction.

---

## E. Non-Functional Requirements

- **Security:** Passwords hashed with Argon2 (`pwdlib[argon2]`), never stored or returned in plaintext; stateless HS256 JWT tokens with expiration (`exp`); CORS restricted to configured frontend origin; role checks enforced server-side.
- **Data Integrity:** All monetary fields use fixed-precision `NUMERIC(10, 2)` (`Decimal`); timestamps stored in UTC; database `CHECK`, `FOREIGN KEY`, and `UNIQUE` constraints act as a second line of defense beneath Pydantic validation.
- **Reliability & Concurrency Safety:** Booking and cancellation execute inside ACID PostgreSQL transactions using row-level locks (`SELECT ... FOR UPDATE`) so concurrent requests for the last seat cannot oversell inventory.
- **Maintainability:** Clear separation of routes, schemas, services, repositories, and ORM models aligned with SOLID principles and Ruff/ESLint formatting rules.
- **Testability:** Pure unit tests for domain calculations/rules, isolated PostgreSQL integration tests for HTTP + DB transactions + concurrency, and Vitest + RTL tests for frontend behavior.
- **Responsive Frontend:** Mobile- and desktop-friendly Tailwind CSS layout with clear loading, empty, sold-out, and error states.
- **Clear API Errors:** Consistent JSON error payloads with accurate HTTP status codes (`400`, `401`, `403`, `404`, `409`, `422`).

---

## F. Scope Boundaries

### In Scope (Mandatory)
- JWT registration & login (`customer` / `admin` roles)
- Admin event creation, update, deletion, and seat top-up
- Customer event browsing and multi-criteria search
- Concurrency-safe ticket booking and personal booking history
- Owner-only pre-event cancellation with exact-once seat restoration
- Full automated TDD test suite (backend + frontend) and documentation

### Out of Scope / Deferred (Optional — Not Included in Baseline)
- Payment gateway integration (Stripe/Razorpay) or refund settlement
- QR code / PDF ticket generation
- Email / SMS / push notifications
- Third-party OAuth / social login or external event provider sync
- Seat-map / numbered seat selection (only aggregate `available_seats` is tracked)
- Waitlists or promo codes
