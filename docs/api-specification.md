# Eventra — REST API Specification

> **Base URL (Development):** `http://localhost:8000`
> **Existing Setup Endpoint (Phase 0 — Unchanged):** `GET /api/health` → `200 OK` `{"status": "healthy", "application": "Eventra"}`

---

## Error Handling & HTTP Status Conventions

| Condition | HTTP Status | Error Payload Format |
| --- | --- | --- |
| Pydantic schema / query type validation error (e.g., invalid email, `tickets: 0`, `tickets: 1.5`) | `422 Unprocessable Entity` | FastAPI standard validation list: `{"detail": [{"loc": [...], "msg": "...", "type": "..."}]}` |
| Invalid filter logic or malformed domain request (e.g., `min_price > max_price`) | `422 Unprocessable Entity` or `400 Bad Request` | `{"detail": "min_price cannot exceed max_price"}` |
| Missing, malformed, or expired JWT; invalid login credentials | `401 Unauthorized` | `{"detail": "Could not validate credentials"}` / `{"detail": "Invalid email or password"}` |
| Valid JWT, insufficient role (`customer` calling admin endpoint) or non-owner cancellation | `403 Forbidden` | `{"detail": "Admin privileges required"}` / `{"detail": "You are not authorized to cancel this booking"}` |
| Missing event or booking ID | `404 Not Found` | `{"detail": "Event not found"}` / `{"detail": "Booking not found"}` |
| Duplicate email, duplicate `event_code`, insufficient seats, sold-out/started event, duplicate cancellation, or deleting an event with bookings | `409 Conflict` | `{"detail": "Insufficient seats available"}` (clear domain message) |

> **Auth Header Format:** `Authorization: Bearer <jwt_access_token>`

---

## 1. Authentication Endpoints

### `POST /api/auth/register`
- **Purpose:** Register a new customer account.
- **Authentication:** None (public).
- **Authorization:** Open to unauthenticated callers; always assigns `role = "customer"`.
- **Request Body:**
```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "StrongPassword123!"
}
```
- **Example Successful Response (`201 Created`):**
```json
{
  "id": 1,
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "role": "customer",
  "created_at": "2026-12-12T07:00:00Z"
}
```
- **Validation Rules:**
  - `name`: required, non-empty string (1–120 chars after trim).
  - `email`: required, valid email format, normalized to lowercase.
  - `password`: required, minimum 8 characters **[Implementation Decision]**.
- **Possible Error Responses:**
  - `409 Conflict`: Email already registered (`{"detail": "Email is already registered"}`).
  - `422 Unprocessable Entity`: Missing fields, invalid email format, or short password.

---

### `POST /api/auth/login`
- **Purpose:** Verify user credentials and issue a JWT bearer token.
- **Authentication:** None (public).
- **Authorization:** Any registered user (`customer` or `admin`).
- **Request Body:**
```json
{
  "email": "aarav@example.com",
  "password": "StrongPassword123!"
}
```
- **Example Successful Response (`200 OK`):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer"
}
```
- **Validation Rules:**
  - `email`: valid email format, normalized lowercase.
  - `password`: non-empty string.
- **Possible Error Responses:**
  - `401 Unauthorized`: Unknown email or incorrect password (`{"detail": "Invalid email or password."}`).
  - `422 Unprocessable Entity`: Missing or invalidly formatted email/password.

---

### `GET /api/auth/me`
- **Purpose:** Return the currently authenticated database user's public profile (including current database `role`) for frontend session and authorization state.
- **Authentication:** Required (`Bearer` JWT via `get_current_user()`).
- **Authorization:** Any authenticated user (`customer` or `admin`). User identity and role are always loaded from PostgreSQL using the verified JWT `sub` claim; client query parameters such as `?user_id=` are ignored.
- **Example Successful Response (`200 OK`):**
```json
{
  "id": 1,
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "role": "customer",
  "created_at": "2026-12-12T07:00:00Z"
}
```
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing, malformed, or expired JWT, or deleted database user (`WWW-Authenticate: Bearer`).

---

## 2. Event Management Endpoints

### `POST /api/events`
- **Purpose:** Create a new event.
- **Authentication:** Required (`Bearer` JWT).
- **Authorization:** `admin` role only.
- **Request Body:**
```json
{
  "event_code": "EVT-2026-TECH-01",
  "name": "Craftsperson Engineering Summit",
  "venue": "Bengaluru Convention Center",
  "category": "Technology",
  "event_datetime": "2027-01-20T14:30:00Z",
  "ticket_price": "1499.00",
  "available_seats": 150
}
```
- **Example Successful Response (`201 Created`):**
```json
{
  "id": 1,
  "event_code": "EVT-2026-TECH-01",
  "name": "Craftsperson Engineering Summit",
  "venue": "Bengaluru Convention Center",
  "category": "Technology",
  "event_datetime": "2027-01-20T14:30:00Z",
  "ticket_price": "1499.00",
  "available_seats": 150,
  "created_at": "2026-12-12T07:10:00Z",
  "updated_at": "2026-12-12T07:10:00Z"
}
```
- **Validation Rules:**
  - `event_code`: required, non-empty string (1–50 chars).
  - `name`, `venue`, `category`: required, non-empty trimmed strings.
  - `event_datetime`: required, timezone-aware ISO-8601 datetime (normalized to UTC); must be in the future **[Implementation Decision]**.
  - `ticket_price`: required decimal `>= 0` (up to 2 decimal places).
  - `available_seats`: required integer `>= 0`.
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing/invalid JWT.
  - `403 Forbidden`: Authenticated user is not an `admin`.
  - `409 Conflict`: `event_code` already exists.
  - `422 Unprocessable Entity`: Missing fields, negative price/seats, non-integer seats, or invalid datetime.

---

### `GET /api/events`
- **Purpose:** List and optionally filter upcoming events sorted deterministically.
- **Authentication:** None (publicly accessible **[Confirmed Decision]**).
- **Authorization:** Public.
- **Query Parameters (all optional — shared with `GET /api/events/search`):**
  - `name` (string): Case-insensitive substring match on event name.
  - `venue` (string): Case-insensitive substring match on venue.
  - `category` (string): Case-insensitive exact match on category.
  - `start_date` (timezone-aware ISO-8601 datetime, normalized to UTC): Inclusive lower bound for `event_datetime`.
  - `end_date` (timezone-aware ISO-8601 datetime, normalized to UTC): Inclusive upper bound for `event_datetime`.
  - `min_price` (decimal `>= 0`): Inclusive lower bound for `ticket_price`.
  - `max_price` (decimal `>= 0`): Inclusive upper bound for `ticket_price`.
  - `limit` (optional integer, default `20`, min `1`, max `100`) **[Implementation Decision]**
  - `offset` (optional integer, default `0`, min `0`) **[Implementation Decision]**
- **Example Successful Response (`200 OK`):**
```json
[
  {
    "id": 1,
    "event_code": "EVT-2026-TECH-01",
    "name": "Craftsperson Engineering Summit",
    "venue": "Bengaluru Convention Center",
    "category": "Technology",
    "event_datetime": "2027-01-20T14:30:00Z",
    "ticket_price": "1499.00",
    "available_seats": 150,
    "created_at": "2026-12-12T07:10:00Z",
    "updated_at": "2026-12-12T07:10:00Z"
  }
]
```
- **Validation Rules:**
  - Only returns upcoming events with `event_datetime > current UTC time`, ordered deterministically by `(event_datetime ASC, id ASC)`.
  - `min_price >= 0`, `max_price >= 0`, and if both present `min_price <= max_price`.
  - `start_date` and `end_date` must include a timezone offset and if both present `start_date <= end_date`.
  - `limit` (`1..100`), `offset` (`>= 0`).
- **Possible Error Responses:**
  - `422 Unprocessable Entity`: Negative prices, timezone-naive dates, `min_price > max_price`, `start_date > end_date`, or invalid `limit`/`offset`.

---

### `GET /api/events/search`
- **Purpose:** Search and filter upcoming events using database-level criteria (shares the same filter, UTC, deterministic ordering, and pagination behavior as `GET /api/events`).
- **Authentication:** None (publicly accessible **[Confirmed Decision]**).
- **Authorization:** Public.
- **Query Parameters (all optional):**
  - `name` (string): Case-insensitive substring match on event name.
  - `venue` (string): Case-insensitive substring match on venue.
  - `category` (string): Case-insensitive exact match on category.
  - `start_date` (timezone-aware ISO-8601 datetime, normalized to UTC): Inclusive lower bound for `event_datetime`.
  - `end_date` (timezone-aware ISO-8601 datetime, normalized to UTC): Inclusive upper bound for `event_datetime`.
  - `min_price` (decimal `>= 0`): Inclusive lower bound for `ticket_price`.
  - `max_price` (decimal `>= 0`): Inclusive upper bound for `ticket_price`.
  - `limit` (int `1..100`, default `20`), `offset` (int `>= 0`, default `0`) **[Implementation Decision]**.
- **Example Successful Response (`200 OK`):**
```json
[
  {
    "id": 1,
    "event_code": "EVT-2026-TECH-01",
    "name": "Craftsperson Engineering Summit",
    "venue": "Bengaluru Convention Center",
    "category": "Technology",
    "event_datetime": "2027-01-20T14:30:00Z",
    "ticket_price": "1499.00",
    "available_seats": 150,
    "created_at": "2026-12-12T07:10:00Z",
    "updated_at": "2026-12-12T07:10:00Z"
  }
]
```
- **Validation Rules:**
  - Only returns upcoming events with `event_datetime > current UTC time`, ordered deterministically by `(event_datetime ASC, id ASC)`.
  - `min_price >= 0`, `max_price >= 0`, and if both present `min_price <= max_price`.
  - `start_date` and `end_date` must include a timezone offset and if both present `start_date <= end_date`.
  - `limit` (`1..100`), `offset` (`>= 0`).
- **Possible Error Responses:**
  - `422 Unprocessable Entity`: Negative prices, malformed or timezone-naive dates, `min_price > max_price`, `start_date > end_date`, or invalid `limit`/`offset`.

---

### `GET /api/events/{event_id}`
- **Purpose:** Retrieve full details for a single event directly by ID (independently of `GET /api/events`).
- **Authentication:** None (public).
- **Authorization:** Public.
- **Path Parameter:** `event_id` (integer event ID; registered after static `/search` so `/api/events/search` is never intercepted).
- **Example Successful Response (`200 OK`):**
```json
{
  "id": 1,
  "event_code": "EVT-2026-TECH-01",
  "name": "Craftsperson Engineering Summit",
  "venue": "Bengaluru Convention Center",
  "category": "Technology",
  "event_datetime": "2027-01-20T14:30:00Z",
  "ticket_price": "1499.00",
  "available_seats": 150,
  "created_at": "2026-12-12T07:10:00Z",
  "updated_at": "2026-12-12T07:10:00Z"
}
```
- **Validation & Behaviour Rules:**
  - Returns existing events (both upcoming and past) with current `available_seats` and `event_datetime`; the frontend determines booking eligibility from those values.
  - Non-integer `event_id` returns `422 Unprocessable Entity`.
- **Possible Error Responses:**
  - `404 Not Found`: Event ID does not exist (`{"detail": "Event not found."}`).
  - `422 Unprocessable Entity`: Invalid non-integer `event_id`.

---

### `PUT /api/events/:id`
- **Purpose:** Update an existing event's attributes.
- **Authentication:** Required (`Bearer` JWT).
- **Authorization:** `admin` role only.
- **Path Parameter:** `id` (integer event ID).
- **Request Body:**
```json
{
  "event_code": "EVT-2026-TECH-01",
  "name": "Craftsperson Engineering Summit (Updated)",
  "venue": "Bengaluru Convention Center - Hall B",
  "category": "Technology",
  "event_datetime": "2027-01-20T15:00:00Z",
  "ticket_price": "1799.00",
  "available_seats": 200
}
```
- **Example Successful Response (`200 OK`):**
```json
{
  "id": 1,
  "event_code": "EVT-2026-TECH-01",
  "name": "Craftsperson Engineering Summit (Updated)",
  "venue": "Bengaluru Convention Center - Hall B",
  "category": "Technology",
  "event_datetime": "2027-01-20T15:00:00Z",
  "ticket_price": "1799.00",
  "available_seats": 200,
  "created_at": "2026-12-12T07:10:00Z",
  "updated_at": "2026-12-12T07:25:00Z"
}
```
- **Validation Rules:** Same field rules as `POST /api/events`; existing bookings retain their original booking-time `unit_price` and `total_price`.
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing/invalid JWT.
  - `403 Forbidden`: Caller is not `admin`.
  - `404 Not Found`: Event ID does not exist.
  - `409 Conflict`: `event_code` conflicts with a different event.
  - `422 Unprocessable Entity`: Invalid field values.

---

### `DELETE /api/events/:id`
- **Purpose:** Delete an event.
- **Authentication:** Required (`Bearer` JWT).
- **Authorization:** `admin` role only.
- **Path Parameter:** `id` (integer event ID).
- **Example Successful Response (`204 No Content`):** Empty response body.
- **Validation Rules:** Event must exist; **[Confirmed Decision]** cannot delete an event that has existing booking records (preserves booking history).
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing/invalid JWT.
  - `403 Forbidden`: Caller is not `admin`.
  - `404 Not Found`: Event ID does not exist.
  - `409 Conflict`: Event has existing bookings and cannot be deleted.

---

### `POST /api/events/{event_id}/seats`
- **Purpose:** Atomically increment `available_seats` for an existing event using a PostgreSQL `SELECT ... FOR UPDATE` row lock.
- **Authentication:** Required (`Bearer` JWT).
- **Authorization:** `admin` role only.
- **Path Parameter:** `event_id` (integer event ID).
- **Request Body:**
```json
{
  "seats_to_add": 50
}
```
- **Example Successful Response (`200 OK`):**
```json
{
  "id": 1,
  "event_code": "EVT-2026-TECH-01",
  "name": "Craftsperson Engineering Summit (Updated)",
  "venue": "Bengaluru Convention Center - Hall B",
  "category": "Technology",
  "event_datetime": "2027-01-20T15:00:00Z",
  "ticket_price": "1799.00",
  "available_seats": 250,
  "created_at": "2026-12-12T07:10:00Z",
  "updated_at": "2026-12-12T07:30:00Z"
}
```
- **Validation & Transaction Rules:**
  - `seats_to_add` must be a strict positive integer (`>= 1`, max `2_147_483_647`); booleans, floats, and numeric strings are rejected.
  - Locks the target `events` row with PostgreSQL `SELECT ... FOR UPDATE` before computing and committing the new `available_seats` count; leaves `ticket_price`, `event_code`, and dates unchanged, and rolls back on database errors.
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing/invalid JWT.
  - `403 Forbidden`: Caller is not `admin`.
  - `404 Not Found`: Event ID does not exist.
  - `409 Conflict`: Resulting seat count exceeds PostgreSQL 32-bit integer limit (`2_147_483_647`).
  - `422 Unprocessable Entity`: `seats_to_add <= 0`, float (e.g. `1.5`), boolean, or non-integer string.

---

## 3. Booking & Cancellation Endpoints

### `POST /api/events/{event_id}/book`
- **Purpose:** Book tickets for an upcoming event in a concurrency-safe transaction.
- **Authentication:** Required (`Bearer` JWT via `get_current_user()`).
- **Authorization:** Any authenticated user (`customer` or `admin`). Booking `user_id` is always derived exclusively from `current_user.id`.
- **Path Parameter:** `event_id` (integer event ID).
- **Request Body (`BookingCreate` — `extra="forbid"`):**
```json
{
  "tickets": 2
}
```
- **Example Successful Response (`201 Created`):**
```json
{
  "id": 10,
  "user_id": 1,
  "event_id": 1,
  "tickets": 2,
  "unit_price": "1499.00",
  "total_price": "2998.00",
  "booking_datetime": "2026-12-12T08:00:00Z",
  "status": "CONFIRMED"
}
```
- **Validation & Transaction Rules:**
  - `tickets`: strict positive integer `>= 1` (max `2_147_483_647`); rejects `0`, negative numbers, floats, booleans, strings, `null`, missing field, and unexpected body fields such as `user_id` (`422`).
  - Locks target `events` row with PostgreSQL `SELECT ... FOR UPDATE` (`populate_existing=True`) inside the active SQLAlchemy transaction.
  - Event must exist (`404`: `"Event not found."`).
  - Event must not have started: `event.event_datetime > now(UTC)` (`409`).
  - `event.available_seats >= tickets` checked under the row lock (`409`).
  - `unit_price = event.ticket_price` and `total_price = unit_price * tickets` (`Decimal`) captured at booking time alongside UTC `booking_datetime` and `status = "CONFIRMED"`, with `event.available_seats` decremented and committed atomically.
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing, malformed, or expired JWT (`WWW-Authenticate: Bearer`).
  - `404 Not Found`: Event ID does not exist.
  - `409 Conflict`: Insufficient seats, sold-out event, or event has already started.
  - `422 Unprocessable Entity`: `tickets < 1`, non-integer (`1.5`, `true`, `"2"`), `null`, missing field, or unexpected fields such as `user_id`.

---

### `GET /api/bookings/me`
- **Purpose:** Retrieve all bookings belonging to the authenticated user.
- **Authentication:** Required (`Bearer` JWT via `get_current_user()`).
- **Authorization:** Returns only bookings where `booking.user_id == current_user.id` (even admins only see their own bookings; client-supplied `user_id` query parameters are ignored).
- **Example Successful Response (`200 OK`):**
```json
[
  {
    "id": 10,
    "user_id": 1,
    "event_id": 1,
    "tickets": 2,
    "unit_price": "1499.00",
    "total_price": "2998.00",
    "booking_datetime": "2026-12-12T08:00:00Z",
    "status": "CONFIRMED",
    "event": {
      "id": 1,
      "event_code": "EVT-2026-TECH-01",
      "name": "Craftsperson Engineering Summit",
      "venue": "Bengaluru Convention Center",
      "category": "Technology",
      "event_datetime": "2027-01-20T14:30:00Z"
    }
  }
]
```
- **Validation & Query Rules:**
  - Derived solely from authenticated JWT identity (`current_user.id`); returns `[]` when no bookings exist.
  - Returns both `CONFIRMED` and `CANCELLED` bookings ordered deterministically newest first: `(booking_datetime DESC, id DESC)`.
  - Preserves original `tickets`, `unit_price`, and `total_price` snapshots regardless of subsequent event price edits; no pagination parameters (`limit`/`offset`).
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing, malformed, or expired JWT (`WWW-Authenticate: Bearer`).

---

### `POST /api/bookings/{booking_id}/cancel`
- **Purpose:** Atomically cancel a confirmed booking before the event starts and restore booked seats once.
- **Authentication:** Required (`Bearer` JWT via `get_current_user()`).
- **Authorization:** Booking owner only (`booking.user_id == current_user.id`); non-owners (including admins) receive `403 Forbidden`.
- **Path Parameter:** `booking_id` (integer booking ID).
- **Request Body:** None required.
- **Example Successful Response (`200 OK`):**
```json
{
  "id": 10,
  "user_id": 1,
  "event_id": 1,
  "tickets": 2,
  "unit_price": "1499.00",
  "total_price": "2998.00",
  "booking_datetime": "2026-12-12T08:00:00Z",
  "status": "CANCELLED"
}
```
- **Validation & Transaction Rules:**
  - Acquires `SELECT ... FOR UPDATE` row locks in deterministic order (`bookings` first, then `events`, both with `populate_existing=True`) inside the existing SQLAlchemy transaction.
  - Booking must exist (`404`: `"Booking not found."`).
  - Caller must be booking owner (`403`: `"You are not authorized to cancel this booking."`).
  - Booking `status` must be `"CONFIRMED"` (`409`: `"Booking is already cancelled."`).
  - Event must not have started (`event.event_datetime <= now(UTC)` rejected with `409`: `"Event has already started."`).
  - Restores `booking.tickets` to `event.available_seats` and marks `booking.status = "CANCELLED"` atomically without altering `tickets`, `unit_price`, `total_price`, or `booking_datetime`.
- **Possible Error Responses:**
  - `401 Unauthorized`: Missing, malformed, or expired JWT (`WWW-Authenticate: Bearer`).
  - `403 Forbidden`: Booking belongs to another user (`"You are not authorized to cancel this booking."`).
  - `404 Not Found`: Booking ID does not exist (`"Booking not found."`).
  - `409 Conflict`: Booking already cancelled (`"Booking is already cancelled."`) or event has already started (`"Event has already started."`).
