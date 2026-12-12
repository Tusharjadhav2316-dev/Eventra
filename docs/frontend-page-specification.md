# Eventra — Frontend Page Specification

> **Purpose:** This document defines the complete route architecture, cross-cutting client state/error contracts, and detailed behavioral specification for every Customer and Admin page in **Eventra**.
>
> **Sources of Truth:** Backend behavior is governed by the actual Pydantic schemas and FastAPI routes documented in [api-specification.md](api-specification.md). Visual tokens and reusable component geometry follow [frontend-design-system.md](frontend-design-system.md).

---

## 1. Cross-Cutting Application Architecture

### 1.1 Route & Access Control Matrix

| Path | Page Name | Access Level | Primary Backend API(s) |
| --- | --- | --- | --- |
| `/` | Home / Event Discovery | Public | `GET /api/events`, `GET /api/events/search` |
| `/login` | Login | Public (redirects away if already logged in) | `POST /api/auth/login`, `GET /api/auth/me` |
| `/register` | Registration | Public (redirects away if already logged in) | `POST /api/auth/register` |
| `/events/:eventId` | Event Details & Booking | Public read; booking gated by auth | `GET /api/events/{event_id}`, `POST /api/events/{event_id}/book` |
| `/bookings/confirmation` | Booking Confirmation | Protected (`customer` or `admin`) | Uses navigation `BookingResponse` state; links to `GET /api/bookings/me` on reload |
| `/bookings` | My Bookings | Protected (`customer` or `admin`) | `GET /api/bookings/me`, `POST /api/bookings/{booking_id}/cancel` |
| `/admin` | Admin Dashboard | Admin-only (`role === 'admin'`) | `GET /api/events`, `DELETE /api/events/{event_id}` |
| `/admin/events/new` | Create Event | Admin-only (`role === 'admin'`) | `POST /api/events` |
| `/admin/events/:eventId/edit` | Edit Event | Admin-only (`role === 'admin'`) | `GET /api/events/{event_id}`, `PUT /api/events/{event_id}`, `DELETE /api/events/{event_id}` |
| `/admin/events/:eventId/seats` | Add Seats | Admin-only (`role === 'admin'`) | `GET /api/events/{event_id}`, `POST /api/events/{event_id}/seats` |
| `*` | Not Found Fallback | Public | None (client-side 404 navigation back to `/`) |

### 1.2 Authentication Lifecycle (`AuthContext`)

```text
App Startup
   │
   ├── No token in localStorage ──► user = null, isLoading = false (Visitor)
   │
   └── Token exists ──► GET /api/auth/me (Authorization: Bearer <token>)
                           ├── 200 OK ──► user = UserResponse (authoritative role from DB)
                           └── 401    ──► clear token + user = null (expired/deleted/invalid)
```

- **Token Persistence:** Store only the opaque JWT `access_token` string in `localStorage` (`eventra_access_token`). Never store passwords or rely on a locally stored `role` string for authorization decisions.
- **Role Authority:** `user.role` (`"customer" | "admin"`) always comes strictly from `GET /api/auth/me`.
- **Route Guards:**
  - `ProtectedRoute`: While `isLoading === true`, renders a centered neutral loading indicator (never flashes protected content or prematurely redirects). If `!user`, redirects via `<Navigate to="/login" state={{ from: location }} replace />`.
  - `AdminRoute`: Same loading guard; if `!user`, redirects to `/login`; if `user.role !== "admin"`, renders a clear **403 Access Denied** screen (with `"Return to Events"` CTA) or redirects safely without rendering admin forms/actions.
- **Global 401 Response Interceptor:** Any protected API response returning `401 Unauthorized` triggers centralized session cleanup (clears token and `user` state) except on `/api/auth/login` (where `401` displays `"Invalid email or password."` inline).

### 1.3 Normalized Error Handling
Backend responses come in two documented JSON shapes (`{"detail": "Message"}` or Pydantic validation arrays `{"detail": [{"loc": [...], "msg": "...", "type": "..."}]}`). Every API service passes Axios failures through one centralized error normalizer producing:
- `status: number | null`
- `message: string` (human-readable primary message; never raw JS error stacks or Axios internal noise)
- `fieldErrors: Record<string, string>` (mapped from Pydantic `loc[loc.length - 1]` entries for inline form highlighting)

### 1.4 Precision Rules for Dates & Prices
- **Prices:** Backend sends `"1499.00"` (`Decimal` serialized as JSON string). Client subtotal previews (`unitPrice * quantity`) compute in integer minor units (cents/paise: `Math.round(Number(ticketPrice) * 100) * quantity / 100`) to avoid binary float artifacts (`0.1 + 0.2`), while post-booking screens always display the exact backend `unit_price` and `total_price`.
- **Dates & Filters:** Query filters `start_date` and `end_date` require timezone-aware ISO-8601 values (e.g., converting local `date` inputs to start-of-day / end-of-day UTC or explicit local offset ISO-8601 strings before calling `/api/events/search`).

---

## 2. Customer Pages Specification

### A. Home / Event Discovery (`/`)
- **Purpose:** Public marketplace landing page allowing anyone to browse upcoming events, search by keyword/venue, filter by category/date/price, and navigate to an event's booking page.
- **User Type:** Unauthenticated Visitor, Customer, Admin.
- **Layout & Components:** `Navbar` -> compact Hero banner (brand pitch + quick anchor/search prompt) -> `EventSearchFilters` bar -> responsive 1/2/3-column `EventCard` grid -> simple Previous/Next pagination controls -> `Footer`.
- **API Dependencies:**
  - Initial / unfiltered load: `GET /api/events?limit=12&offset={offset}` (or `limit=20`).
  - Filtered / searched load: `GET /api/events/search` with only non-empty supported parameters:
    `name`, `venue`, `category`, `start_date`, `end_date`, `min_price`, `max_price`, `limit`, `offset`.
  - **Plain-Array Pagination Rule:** Because the backend returns `EventResponse[]` (not `{ items, total_count }`), "Next Page" is enabled when `events.length === limit` and disabled when `events.length < limit`; "Previous Page" is enabled when `offset > 0`.
- **Data Fields Displayed:** `id`, `event_code`, `name`, `venue`, `category`, `event_datetime` (formatted cleanly in user locale/timezone), `ticket_price`, `available_seats` (status badge). Zero invented descriptions or image URLs.
- **Loading / Empty / Error States:**
  - *Loading:* 6 skeleton cards matching card aspect ratio.
  - *Empty:* Dedicated empty panel (`"No upcoming events found"` / `"No events match your current filters"`) with `"Reset Filters"` button when filters are active.
  - *Error:* `ErrorAlert` showing normalized backend error (`422` filter validation messages like `"min_price cannot exceed max_price."`, or network unreachable error) + `"Try Again"` button.
- **Form Validation:** Client-side pre-checks on `min_price <= max_price`, non-negative prices, and `start_date <= end_date` before dispatching query, plus backend `422` surfacing.
- **Responsive & Accessibility:** Full-width stacked search controls on `375px`/`390px`; collapsible/clean filter row on mobile; `<h2>` section headings; `aria-live="polite"` result summary (`"Showing {N} upcoming events"`).
- **Important Test Scenarios:** Initial `GET /api/events` load; search by `name`/`venue`/`category` calling `GET /api/events/search`; date & price filter serialization (`start_date`, `end_date`, `min_price`, `max_price`); empty results state & reset; `422`/network error alert & retry; clicking `View Details` navigates to `/events/{id}`.

---

### B. Login (`/login`)
- **Purpose:** Authenticate an existing customer or admin and initialize verified session state.
- **User Type:** Unauthenticated Visitor (already authenticated users redirect to `/`).
- **Layout & Components:** Centered `max-w-md` white card inside `MainLayout`, email & password form, inline error alert, link to `/register`.
- **API Dependencies:** `POST /api/auth/login` (`{ email, password }` -> `{ access_token, token_type }`), followed immediately by `GET /api/auth/me` to fetch `UserResponse` (`id`, `name`, `email`, `role`, `created_at`).
- **Data Fields:** `email` (trimmed/valid email), `password` (non-empty).
- **Loading / Empty / Error States:**
  - *Loading:* Submit button disabled with `"Signing in..."` label during request.
  - *Error:* `401` displays `"Invalid email or password."`; `422` maps field validation messages; if `/api/auth/me` fails unexpectedly, clears token and displays session error.
- **Form Validation:** Client check for valid email format and non-empty password on submit without leaking server internals.
- **Responsive & Accessibility:** Full-width card within `px-4` padding on `375px`; `<label htmlFor>` on every input; password field has `autoComplete="current-password"` and optional show/hide toggle with accessible label.
- **Expected Interactions & Redirects:** Redirects back to preserved `location.state.from` if present (e.g., `/events/4` or `/bookings`), otherwise `/` (or `/admin` when an admin logs in directly without a `from` route).
- **Important Test Scenarios:** Valid customer login + `GET /api/auth/me` user hydration; admin login role detection; invalid credentials `401` display; missing/invalid email validation; double-submit prevention; redirect restoration back to origin route.

---

### C. Registration (`/register`)
- **Purpose:** Allow new visitors to create a standard customer account.
- **User Type:** Unauthenticated Visitor.
- **Layout & Components:** Centered `max-w-md` card with `name`, `email`, `password`, submit CTA, link to `/login`.
- **API Dependencies:** `POST /api/auth/register` (`{ name, email, password }` -> `201 Created` `UserResponse`). Note: does **not** issue a JWT; client either navigates to `/login` with a success banner (`"Account created successfully. Please sign in."`) or offers a one-click path to log in without storing plaintext passwords in state.
- **Data Fields & Validation (Matching `RegisterRequest`):**
  - `name`: required, `1–120` chars after trim.
  - `email`: required, valid email format.
  - `password`: required, minimum `8` characters, non-blank (`max 128`).
- **Error States:** `409 Conflict` surfaces `"Email is already registered."`; `422` maps field-level errors (`name`, `email`, `password`).
- **Responsive & Accessibility:** Touch-friendly `min-h-11` inputs; clear password requirement hint linked via `aria-describedby`.
- **Important Test Scenarios:** Successful customer creation & redirect notice; duplicate email `409` handling; short/blank password client & server validation; invalid email rejection; confirming role selector is never exposed in public registration.

---

### D. Event Details (`/events/:eventId`)
- **Purpose:** Show complete verified details of a specific event and enable authenticated ticket booking.
- **User Type:** Visitor (read-only + sign-in CTA), Customer, Admin.
- **Layout & Components:** Back link (`← Back to Events`), two-column desktop split (`7 / 5` on `lg:`, single column below `1024px`):
  - **Left column:** Category visual banner, event `name` (`h1`), `event_code` badge, structured metadata grid (`venue`, `category`, formatted `event_datetime`, `ticket_price`, `available_seats`, `created_at` / `updated_at` timestamp metadata). **No fabricated `description` or `image_url`.**
  - **Right column (Booking Panel):** Unit price, live available seats badge, quantity selector (`-` / numeric input / `+` clamped `1..available_seats`), integer subtotal preview, and action area.
- **API Dependencies:**
  - Load: `GET /api/events/{event_id}` (returns both upcoming and past events).
  - Book: `POST /api/events/{event_id}/book` (`{ tickets }`, `Authorization: Bearer <token>`).
- **Eligibility & Gate States:**
  - *Unauthenticated Visitor:* Shows event info & price; booking panel displays `"Sign in to book tickets"` linking to `/login` with `state: { from: "/events/{eventId}" }`.
  - *Past Event (`event_datetime <= now`):* Shows clear `"Event Has Started / Ended"` notice; booking form disabled.
  - *Sold Out (`available_seats === 0`):* Shows `"Sold Out"` badge; booking button disabled.
  - *Bookable (`available_seats > 0` and upcoming and authenticated):* Enables booking form with submit lock (`isBooking`).
- **Loading / Empty / Error States:**
  - *Loading:* Structured detail + booking card skeletons.
  - *404 Missing / 422 Invalid ID:* Clean `"Event not found"` screen with `"Browse Upcoming Events"` link.
  - *Booking Error (`409` / `422` / `401`):* Shows exact backend error (`"Insufficient seats available."`, `"Cannot book tickets for an event that has already started."`), and refreshes `GET /api/events/{event_id}` on `409` so current seat counts stay accurate without falsifying inventory locally.
- **Important Test Scenarios:** Loading upcoming event; `404` missing event; past event read-only view; unauthenticated guest login redirect; valid booking calling `{ tickets }` and navigating to confirmation; invalid quantity (`0`, > `available_seats`, non-integer) blocked; double-click submit lock; backend `409` conflict displayed accurately.

---

### E. Booking Confirmation (`/bookings/confirmation`)
- **Purpose:** Present authoritative proof of a newly confirmed booking returned by `POST /api/events/{event_id}/book`.
- **User Type:** Authenticated Customer / Admin (wrapped in `ProtectedRoute`).
- **Layout & Components:** Single `max-w-2xl` centered confirmation card with green success indicator, booking summary table (`Booking Reference #id`, `Status: CONFIRMED`, `Booking Date`, `Tickets`, `Unit Price` snapshot, `Total Price` snapshot), event summary (`name`, `event_code`, `venue`, `event_datetime`), and two actions (`View My Bookings` -> `/bookings`, `Browse More Events` -> `/`).
- **API & Reload Recovery Behavior:**
  - Reads `{ booking, event }` passed via React Router navigation state directly from the `201 Created` booking response.
  - **Zero Fabrication on Page Reload:** If refreshed or visited directly without navigation state, **never** invents booking numbers or prices. Instead displays a clean `"Confirmation details are stored in your booking history"` recovery card with a primary `"Go to My Bookings"` button (`GET /api/bookings/me`).
- **Important Test Scenarios:** Displays exact `id`, `tickets`, `unit_price`, `total_price`, `status`, and `booking_datetime`; displays recovery path cleanly if location state is absent.

---

### F. My Bookings (`/bookings`)
- **Purpose:** Display the authenticated user's complete booking history (`CONFIRMED` and `CANCELLED`) with price-snapshot integrity and safe cancellation.
- **User Type:** Authenticated Customer or Admin (`ProtectedRoute`).
- **Layout & Components:** Header (`"My Bookings"`), responsive list/table of `BookingHistoryResponse` items, `ConfirmationModal` for cancellations.
- **API Dependencies:**
  - Load & Refresh: `GET /api/bookings/me`
  - Cancel: `POST /api/bookings/{booking_id}/cancel` (empty body)
- **Data Fields Displayed:**
  - Booking fields: `id`, `tickets`, `unit_price`, `total_price`, `booking_datetime`, `status`.
  - Nested `event` fields: `name`, `event_code`, `venue`, `category`, `event_datetime`.
- **Cancellation Rules & UI States:**
  - Cancel button appears **only** when `booking.status === "CONFIRMED"` AND `new Date(booking.event.event_datetime).getTime() > Date.now()`.
  - Clicking `Cancel Booking` opens `ConfirmationModal` summarizing the booking (`#id`, `event.name`, `tickets`).
  - Confirming disables the dialog confirm button (`"Cancelling..."`) and invokes `POST /api/bookings/{id}/cancel`.
  - Only after `200 OK` closes modal, triggers `GET /api/bookings/me` refresh so status updates to `CANCELLED` (preserving original `tickets`, `unit_price`, and `total_price` snapshot) and announces `"Booking cancelled and seats restored."`.
  - If backend rejects (`409` `"Booking is already cancelled."` / `"Event has already started."`, `403`, `404`), displays the backend message inside the alert without marking the booking cancelled.
- **Loading / Empty / Error States:** Skeleton rows while loading; empty state (`"You haven't booked any events yet."` + `"Explore Events"` CTA); error alert with retry button.
- **Important Test Scenarios:** Loads mixed `CONFIRMED`/`CANCELLED` bookings with nested event info; preserves snapshot pricing; hides cancel on already-cancelled or started events; modal confirm flow + history refresh; backend `409` rejection message shown cleanly.

---

## 3. Admin Pages Specification (`role === "admin"`)

### G. Admin Dashboard (`/admin`)
- **Purpose:** Central management console for administrators to inspect upcoming events, monitor seat inventory, and launch create/edit/add-seats/delete workflows.
- **User Type:** Admin only (`AdminRoute`).
- **Layout & Components:** Header (`"Admin Dashboard"` + `+ Create Event` CTA), honest summary bar showing count of **Upcoming Events** returned by `GET /api/events` (and an explicit note clarifying that past events are not listed by the upcoming-events feed), responsive Events Table (table on `md:`+, stacked cards on `<768px`), and Delete `ConfirmationModal`.
- **API Dependencies:**
  - List upcoming events: `GET /api/events?limit=100&offset=0` (with clear pagination controls if a full page of 100 is returned).
  - Delete action: `DELETE /api/events/{event_id}`.
- **Data Fields:** `event_code`, `name`, `category`, `venue`, `event_datetime`, `ticket_price`, `available_seats`, plus row actions (`Edit`, `Add Seats`, `Delete`).
- **Loading / Empty / Error States:** Table skeleton rows; empty state with `"Create Your First Event"` button; API error banner.
- **Important Test Scenarios:** Admin sees event table & upcoming count; customer attempting `/admin` is denied; delete dialog confirms and removes event on `204`; delete keeps event and shows `"Cannot delete event with existing booking history."` on `409`.

---

### H. Create Event (`/admin/events/new`)
- **Purpose:** Publish a new upcoming event listing.
- **User Type:** Admin only (`AdminRoute`).
- **API Dependency:** `POST /api/events`.
- **Form Fields & Validation (`EventCreate`):**
  - `event_code`: required, trimmed string (`1–50` chars).
  - `name`: required, trimmed string (`1–200` chars).
  - `venue`: required, trimmed string (`1–200` chars).
  - `category`: required, trimmed string (`1–100` chars; preset suggestions + custom input allowed).
  - `event_datetime`: required local date/time input (`datetime-local`), validated to be strictly in the future and serialized to UTC ISO-8601 (`toISOString()`).
  - `ticket_price`: required decimal `>= 0` (up to 2 decimal places), sent as valid decimal string/number (`>= 0`).
  - `available_seats`: required integer `>= 0`.
- **States & Feedback:** Submit lock (`"Creating Event..."`), inline field validation (`422`), duplicate `event_code` (`409` `"Event code already exists."`), redirect to `/admin` with success notice on `201 Created`.
- **Important Test Scenarios:** Valid event payload sent with UTC ISO datetime -> `201`; negative price/seats/past date rejected; `409` duplicate `event_code` displayed clearly.

---

### I. Edit Event (`/admin/events/:eventId/edit`)
- **Purpose:** Update an existing event's attributes via full replacement (`PUT /api/events/{event_id}`).
- **User Type:** Admin only (`AdminRoute`).
- **API Dependencies:** Load initial values via `GET /api/events/{event_id}`; save via `PUT /api/events/{event_id}`.
- **Key Backend Rules Reflected in UI:**
  - Sends all required `EventUpdate` fields (`event_code`, `name`, `venue`, `category`, `event_datetime` future UTC, `ticket_price`, `available_seats`).
  - Displays helper note near `available_seats`: *"You may reduce seats or keep current inventory (`N`). To add more seats, use Add Seats."* plus a direct link to `/admin/events/{eventId}/seats`.
  - Pre-populates `datetime-local` in user's local timezone converted accurately from backend UTC string and re-serializes to UTC ISO-8601 on submit.
  - Surfaces `409` conflicts (`"Cannot increase available seats via update; use the add-seats endpoint."` or `"Event code already exists."`) and `404` (`"Event not found."`).
- **Important Test Scenarios:** Form pre-fills from `GET /api/events/{id}`; `PUT` sends full payload & redirects/shows success; attempting to increase `available_seats` via edit warns/displays backend `409` clearly; `404` handled gracefully.

---

### J. Add Seats (`/admin/events/:eventId/seats`)
- **Purpose:** Safely replenish available ticket inventory for an event without touching prices or event metadata.
- **User Type:** Admin only (`AdminRoute`).
- **API Dependencies:** Load context via `GET /api/events/{event_id}`; mutate via `POST /api/events/{event_id}/seats` (`{ seats_to_add }`).
- **Layout & Validation:**
  - Read-only Event Summary panel (`name`, `event_code`, `event_datetime`, `ticket_price`, current `available_seats`).
  - Numeric input `seats_to_add` requiring strict positive integer (`>= 1`, max `2_147_483_647`).
  - Live preview (`"New available seats after update: {current + seats_to_add}"` when valid).
  - Errors: `422` non-integer / `<= 0`; `409` integer overflow; `404` missing event.
  - On `200 OK`: Updates displayed `available_seats` immediately from server response and provides feedback + `"Back to Dashboard"` link.
- **Important Test Scenarios:** Loads current inventory; sends exact `{"seats_to_add": N}` body; rejects `0`/negative/decimal inputs; updates seat count after `200`; displays `409` overflow error.

---

### K. Delete Event Confirmation (Dialog in `/admin` & `/admin/events/:eventId/edit`)
- **Purpose:** Prevent accidental event deletion while strictly respecting booking-history protection.
- **User Type:** Admin only.
- **API Dependency:** `DELETE /api/events/{event_id}`.
- **Behavior:**
  - Opens `ConfirmationModal` displaying event `name` and `event_code` with clear warning (*"This permanently deletes the event if it has no booking history."*).
  - Confirming triggers `DELETE /api/events/{id}` with loading state (`"Deleting..."`).
  - `204 No Content`: closes dialog, refreshes/removes event from table (or returns to `/admin` if triggered from Edit page), announces `"Event deleted."`.
  - `409 Conflict`: keeps dialog/banner open showing `"Cannot delete event with existing booking history."` without removing the row from UI state.
- **Important Test Scenarios:** Cancel dismisses without API call; `204` deletes and updates UI; `409` preserves row and displays conflict message.
