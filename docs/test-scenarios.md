# Eventra — TDD Test Plan & Implementation Roadmap

> **Core Discipline:** Every business feature will be built strictly following **RED → GREEN → REFACTOR**:
> 1. **RED:** Write a failing test describing one concrete requirement or edge case.
> 2. **RUN & VERIFY FAILURE:** Run the test and confirm it fails for the expected reason.
> 3. **GREEN:** Write the smallest clean code change needed to pass the test.
> 4. **RUN & VERIFY PASS:** Confirm the new test passes.
> 5. **REFACTOR:** Clean up duplication, naming, and structure while keeping all tests green.
> 6. **REGRESSION CHECK:** Run the relevant full test suite before committing.

---

## A. Authentication & Authorization Tests

| ID | Scenario | Layer | Expected Outcome |
| --- | --- | --- | --- |
| AUTH-01 | Successful customer registration (`POST /api/auth/register`) | Integration | `201 Created`, user persisted with `role="customer"`, `hashed_password` omitted from response |
| AUTH-02 | Duplicate email registration (including case difference, e.g. `User@Example.com`) | Integration | `409 Conflict`, no duplicate user row created |
| AUTH-03 | Invalid email format on registration | Integration | `422 Unprocessable Entity` |
| AUTH-04 | Missing required registration fields (`name`, `email`, or `password`) | Integration | `422 Unprocessable Entity` |
| AUTH-05 | Password hashing with Argon2 | Unit | Stored hash != plaintext, starts with `$argon2`, verifies true for correct password and false for wrong password |
| AUTH-06 | Successful login (`POST /api/auth/login`) | Integration | `200 OK`, returns valid `bearer` JWT containing `sub`, `iat`, and `exp` claims |
| AUTH-07 | Login with incorrect password or unknown email | Integration | `401 Unauthorized` with generic error message |
| AUTH-08 | Invalid, tampered, or expired JWT on protected route | Integration | `401 Unauthorized` |
| AUTH-09 | Accessing protected route (`GET /api/bookings/me` or `POST /api/events/1/book`) without `Authorization` header | Integration | `401 Unauthorized` |
| AUTH-10 | Authenticated `customer` attempting `admin` operation (`POST /api/events`) | Integration | `403 Forbidden` |
| AUTH-11 | Current authenticated profile (`GET /api/auth/me`) | Integration | `200 OK` with `UserResponse` for customer/admin, ignores `?user_id=`, omits password hash; `401` for missing/malformed/expired JWT or deleted user |

---

## B. Event Management Tests

| ID | Scenario | Layer | Expected Outcome |
| --- | --- | --- | --- |
| EVT-01 | Admin creates an event (`POST /api/events`) | Integration | `201 Created`, event stored in PostgreSQL with UTC `event_datetime` and `Decimal` price |
| EVT-02 | Customer attempts to create an event | Integration | `403 Forbidden`, no event created |
| EVT-03 | Creating event with duplicate `event_code` | Integration | `409 Conflict` |
| EVT-04 | Creating event with missing required details | Integration | `422 Unprocessable Entity` |
| EVT-05 | Creating event with negative `ticket_price` | Integration / Unit | `422 Unprocessable Entity` |
| EVT-06 | Creating event with negative `available_seats` or fractional seats | Integration | `422 Unprocessable Entity` |
| EVT-07 | Admin updates an event (`PUT /api/events/:id`) | Integration | `200 OK`, updated fields persisted, `updated_at` refreshed |
| EVT-08 | Customer attempts to update an event | Integration | `403 Forbidden` |
| EVT-09 | Admin deletes an event without bookings (`DELETE /api/events/:id`) | Integration | `204 No Content`, event removed from DB |
| EVT-10 | Admin attempts to delete an event that has existing bookings | Integration | `409 Conflict`, event and booking history preserved intact |
| EVT-11 | Customer attempts to delete an event | Integration | `403 Forbidden` |
| EVT-12 | Admin adds seats (`POST /api/events/{event_id}/seats` with `{"seats_to_add": 50}`) | Integration | `200 OK`, `available_seats` increases atomically under `SELECT ... FOR UPDATE` without altering price/code/dates; `409` on integer overflow; DB failure rolls back |
| EVT-13 | Admin adds invalid seat count (`0`, `-1`, `1.5`, `true`, `false`, or `"10"`) | Integration | `422 Unprocessable Entity`, `available_seats` unchanged |
| EVT-14 | Listing upcoming events without authentication (`GET /api/events`) | Integration | `200 OK` publicly accessible, supports optional filters/pagination, returns only future events (`event_datetime > now`) in deterministic chronological order (`event_datetime ASC, id ASC`); past events excluded |
| EVT-15 | Retrieving event details by ID without authentication (`GET /api/events/{event_id}`) | Integration | `200 OK` with full `EventResponse` for upcoming or past events independently of `GET /api/events`; `404` (`"Event not found."`) when missing; `422` for non-integer ID; `/api/events/search` unaffected |

---

## C. Search & Filtering Tests

| ID | Scenario | Layer | Expected Outcome |
| --- | --- | --- | --- |
| SRCH-01 | Search by partial case-insensitive `name` without authentication (`GET /api/events` and `GET /api/events/search`) | Integration | `200 OK` publicly accessible, returns only upcoming events matching substring in deterministic `(event_datetime ASC, id ASC)` order |
| SRCH-02 | Search by partial case-insensitive `venue` | Integration | Returns only upcoming events matching venue substring |
| SRCH-03 | Search by `category` (case-insensitive) | Integration | Returns upcoming events matching category |
| SRCH-04 | Search by UTC-normalized `start_date` and `end_date` range | Integration | Returns upcoming events inclusively inside UTC window |
| SRCH-05 | Search by `min_price` | Integration | Returns upcoming events with `ticket_price >= min_price` |
| SRCH-06 | Search by `max_price` | Integration | Returns upcoming events with `ticket_price <= max_price` |
| SRCH-07 | Combined multi-filter search (`category` + `venue` + price range + date range + `limit`/`offset`) | Integration | Applies all predicates and pagination simultaneously at DB level |
| SRCH-08 | Search with no matching events | Integration | `200 OK` with `[]` |
| SRCH-09 | Invalid filter values (`min_price > max_price`, `start_date > end_date`, negative price, naive dates, bad `limit`/`offset`) | Integration | `422 Unprocessable Entity` |

---

## D. Booking Tests

| ID | Scenario | Layer | Expected Outcome |
| --- | --- | --- | --- |
| BOOK-01 | Successful booking of valid ticket quantity | Integration | `201 Created`, booking persisted with `status="CONFIRMED"`, `unit_price`, and `total_price`; `available_seats` decremented |
| BOOK-02 | Unauthenticated booking request | Integration | `401 Unauthorized`, `available_seats` unchanged |
| BOOK-03 | Booking `0` tickets | Integration | `422 Unprocessable Entity`, `available_seats` unchanged |
| BOOK-04 | Booking negative tickets (`-2`) | Integration | `422 Unprocessable Entity`, `available_seats` unchanged |
| BOOK-05 | Booking invalid `tickets` (`1.5`, `true`, `false`, `"2"`, `null`, missing) or extra fields (`user_id`) | Integration | `422 Unprocessable Entity` (`ConfigDict(extra="forbid")`), `available_seats` unchanged |
| BOOK-06 | Booking more tickets than `available_seats` | Integration | `409 Conflict`, `available_seats` unchanged |
| BOOK-07 | Booking a sold-out event (`available_seats = 0`) | Integration | `409 Conflict`, no booking row inserted |
| BOOK-08 | Booking an event that has already started (`event_datetime <= now`) | Integration | `409 Conflict`, `available_seats` unchanged |
| BOOK-09 | Booking total calculation accuracy (`Decimal` arithmetic) | Unit & Integration | `total_price == ticket_price * tickets` exact to 2 decimal places |
| BOOK-10 | Booking-time price snapshot immunity | Integration | Admin updates `event.ticket_price` after booking; existing booking retains original `unit_price` and `total_price` |
| BOOK-11 | Failed booking rollback invariant (mocked commit failure and real PostgreSQL FK constraint failure) | Integration | Commit or DB constraint failure rolls back both `available_seats` deduction and `bookings` insert cleanly |
| BOOK-12 | Booking record ownership & foreign key linkage | Integration | Persisted booking links exact `user_id` and `event_id` and appears in `GET /api/bookings/me` |

---

## E. Cancellation Tests

| ID | Scenario | Layer | Expected Outcome |
| --- | --- | --- | --- |
| CANC-01 | Successful owner cancellation before event starts | Integration | `200 OK`, `status` becomes `"CANCELLED"`, `event.available_seats` increases by `booking.tickets`; `tickets`, `unit_price`, `total_price`, and `booking_datetime` unchanged |
| CANC-02 | Non-owner customer or admin attempts to cancel another user's booking | Integration | `403 Forbidden` (`"You are not authorized to cancel this booking."`), booking remains `"CONFIRMED"`, `available_seats` unchanged |
| CANC-03 | Cancellation attempted at or after event start (`event_datetime <= now(UTC)`) | Integration | `409 Conflict` (`"Event has already started."`), booking remains `"CONFIRMED"`, `available_seats` unchanged |
| CANC-04 | Duplicate cancellation on an already cancelled booking | Integration | `409 Conflict` (`"Booking is already cancelled."`), seats are NOT restored a second time |
| CANC-05 | Seat restoration exactness | Integration | Book 3 of 10 seats (7 left) → cancel → `available_seats` returns to exactly 10 |
| CANC-06 | Atomic rollback on mocked commit failure and real PostgreSQL `DataError` overflow | Integration | Both `booking.status` and `event.available_seats` roll back cleanly when commit fails |
| CANC-07 | Cancelled booking remains visible in `GET /api/bookings/me` | Integration | Returned list includes both `CONFIRMED` and `CANCELLED` bookings ordered `(booking_datetime DESC, id DESC)` with nested `event` summaries |

---

## F. Concurrency Tests

| ID | Scenario | Execution Method | Assertions |
| --- | --- | --- | --- |
| CONC-01 | **Simultaneous Last-Seat Booking:** Event has `available_seats = 1`. Two authenticated customers launch `POST /api/events/:id/book` (`tickets=1`) concurrently using `ThreadPoolExecutor` + `threading.Barrier(2)` against real PostgreSQL. | Multi-threaded HTTP / Service calls against PostgreSQL | 1. Exactly **1** request returns `201 Created` and **1** returns `409 Conflict`.<br>2. `event.available_seats == 0` (never `-1`).<br>3. Exactly **1** `CONFIRMED` booking row exists in `bookings`. |
| CONC-02 | **Simultaneous Multi-Seat Contention:** Event has `available_seats = 5`. Five concurrent requests each try to book `2` tickets (`5 * 2 = 10` requested). | `ThreadPoolExecutor` + `Barrier(5)` against PostgreSQL | 1. At most **2** requests succeed (`4` seats booked); remaining **3** fail with `409 Conflict`.<br>2. Final `available_seats == 1`.<br>3. Sum of `CONFIRMED` booking tickets equals `4`. |
| CONC-03 | **Simultaneous Duplicate Cancellation:** A confirmed booking of `3` tickets is targeted by two concurrent `POST /api/bookings/{booking_id}/cancel` calls from the owner (`Barrier(2)`). | `ThreadPoolExecutor` + `Barrier(2)` against PostgreSQL | 1. Exactly **1** request returns `200 OK` and **1** returns `409 Conflict`.<br>2. `available_seats` increases by `3` **once**, never `6`.<br>3. Booking status is `"CANCELLED"`. |
| CONC-04 | **Simultaneous Admin Seat Addition:** An event (`available_seats = 50`) receives two concurrent `add_seats` calls (`+25` and `+30`) across independent PostgreSQL sessions (`Barrier(2)`). | `ThreadPoolExecutor` + `Barrier(2)` against PostgreSQL | 1. Row-level locking (`SELECT ... FOR UPDATE`) serializes both updates.<br>2. Final `available_seats == 105` with zero lost updates. |
| CONC-05 | **Simultaneous Mixed-Quantity Bookings:** Event has `available_seats = 10`. Five independent sessions request `[4, 4, 3, 2, 2]` tickets concurrently (`Barrier(5)`). | `ThreadPoolExecutor` + `Barrier(5)` against PostgreSQL HTTP sessions | 1. Only `201` and `409` responses occur; confirmed tickets `<= 10`.<br>2. Final `available_seats == 10 - sum(confirmed tickets)` with zero negative inventory or lost updates. |
| CONC-06 | **Cancellation Concurrent with New Booking:** Event has `available_seats = 5`. Owner cancels `3`-ticket booking concurrently while another customer books `2` tickets (`Barrier(2)`). | `ThreadPoolExecutor` + `Barrier(2)` against PostgreSQL HTTP sessions | 1. Both operations serialize via the event row lock.<br>2. Final `available_seats == 6` with `2` confirmed and `3` cancelled tickets. |
| CONC-07 | **Multiple Cancellations on Same Event:** Event has `available_seats = 1`. Three owners concurrently cancel confirmed bookings of `2`, `3`, and `4` tickets (`Barrier(3)`). | `ThreadPoolExecutor` + `Barrier(3)` against PostgreSQL HTTP sessions | 1. All 3 requests return `200 OK` and status `"CANCELLED"`.<br>2. Final `available_seats == 10` with zero lost seat restorations. |

---

## G. Frontend Component Tests (Vitest + React Testing Library)

| ID | Scenario | What Is Tested |
| --- | --- | --- |
| FE-01 | Registration & Login forms | Required field validation, invalid email feedback, submit handler calls auth service, displays API error alert on `401`/`409` |
| FE-02 | Event listing view | Renders event cards (title, venue, category, formatted UTC/local date, price, seats) and empty state when `[]` |
| FE-03 | Search & filter controls | Typing name/venue, choosing category/price/date triggers `GET /api/events/search` with expected params |
| FE-04 | Booking quantity validation | Prevents submitting `0`, negative, or quantities exceeding `available_seats` with clear inline validation |
| FE-05 | Sold-out event UI state | Displays `"Sold Out"` badge and disables booking action when `available_seats === 0` |
| FE-06 | Booking history page | Renders user's bookings (`CONFIRMED` & `CANCELLED`), ticket count, and booking-time total price |
| FE-07 | Cancellation button visibility & action | Cancel button visible only for `CONFIRMED` future bookings; clicking calls cancel endpoint and updates status to `CANCELLED` |
| FE-08 | Admin controls visibility | Create/Edit/Delete/Add Seats controls render when `user.role === "admin"` and are hidden for `customer` / unauthenticated users |
| FE-09 | API loading and error states | Spinner/skeleton visible during pending requests; user-friendly error banner shown when API fails |

---

## H. Test Coverage Strategy

| Test Layer | Location | Purpose & What It Proves |
| --- | --- | --- |
| **Unit Tests** | `backend/tests/unit/` | Proves pure logic in isolation (password hashing/verification, JWT encode/decode expiry, `Decimal` price calculation, date/filter validators) runs in milliseconds without DB overhead. |
| **Integration Tests** | `backend/tests/integration/` | Proves HTTP routing, Pydantic validation, FastAPI dependency injection, SQLAlchemy ORM constraints, PostgreSQL `SELECT ... FOR UPDATE` locking, and real transaction rollbacks work end-to-end against an isolated PostgreSQL test database (`TEST_DATABASE_URL`). |
| **Frontend Component Tests** | `frontend/src/tests/` | Proves UI rendering, conditional role/sold-out states, form validation, and error/loading UX using React Testing Library and mocked Axios services. |
| **End-to-End Verification** | Manual / Playwright (optional) | Proves full browser → Vite → FastAPI → PostgreSQL integration across login, booking, and cancellation before submission. |

> **Meaningful Coverage vs. Vanity Metrics:** Coverage (`pytest --cov=app`) is used to detect untested branches (especially error paths, role guards, and rollback branches), **not** to chase an artificial 100% score with trivial getter assertions. Every business rule and failure path in Sections A–F must have an explicit behavioral assertion.

---

## I. Recommended Implementation Roadmap (Phases 2–10)

| Phase | Scope | First RED Tests to Write |
| --- | --- | --- |
| **Phase 2** | Database models (`User`, `Event`, `Booking`), `CHECK`/unique/FK constraints, initial Alembic migration — **Completed** | Model constraint & relationship tests (unique `email`/`event_code`, negative seat/price `IntegrityError`, `tickets >= 1`) |
| **Phase 3** | Registration, Argon2 hashing, login, JWT creation/validation, `get_current_user`, `require_admin` — **Completed** | `AUTH-01` through `AUTH-10` |
| **Phase 4** | Event CRUD (`POST`, `PUT`, `DELETE`), seat addition (`POST /api/events/{event_id}/seats`), public event discovery and search (`GET /api/events`, `GET /api/events/search`) — **Completed** | `EVT-01` through `EVT-14`, `SRCH-01` through `SRCH-09`, `CONC-04` |
| **Phase 5** | Ticket Booking Engine (`POST /api/events/{event_id}/book`, `SELECT ... FOR UPDATE`, price snapshot, rollback safety) — **Completed** | `BOOK-01` through `BOOK-12` and `CONC-01`, `CONC-02`, `CONC-05` |
| **Phase 6** | Booking History (`GET /api/bookings/me`), Cancellation (`POST /api/bookings/{booking_id}/cancel`), and End-to-End Lifecycle Integration (`test_booking_lifecycle.py` Scenarios A–F) — **Completed** | `CANC-01` through `CANC-07`, `CONC-03`, `CONC-06`, `CONC-07`, and E2E lifecycle |
| **Phase 7** | **Next:** Frontend Development (React auth pages, event catalog, search bar, booking flow, history, admin dashboard) | `FE-01` through `FE-09` |
| **Phase 8** | Frontend-backend Integration (live React → FastAPI → PostgreSQL end-to-end verification) | End-to-end verification of auth, search, booking, and cancellation in browser |
| **Phase 9** | QA, Security and CI/CD (concurrency stress checks, GitHub Actions PostgreSQL CI verification) | Full `pytest --cov=app`, `ruff`, `npm test`, `npm run lint`, `npm run build` |
| **Phase 10** | Deployment, Documentation and Interview Preparation (`README.md`, `screenshots/`, `prompts/`, final audit) | Final audit of Git history (`Co-authored-by` trailers), clean working tree, and documentation |
