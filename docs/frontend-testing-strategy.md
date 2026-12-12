# Eventra — Frontend Testing Strategy

> **Objective:** Define a rigorous, interview-defensible testing strategy for Phase 7 combining **strict Red → Green → Refactor TDD** in Vitest + React Testing Library with **real live-browser Playwright E2E verification** against the actual FastAPI + PostgreSQL backend.

---

## 1. TDD Discipline (Red → Green → Refactor)

Every Phase 7 stage (Stages 2–6) follows strict TDD before writing production UI or state modules:

```text
1. SPECIFY  ──► Identify exact contract in frontend-page-specification.md & api-specification.md
      │
2. RED      ──► Write failing Vitest / RTL tests testing behavior, permissions, & errors -> run & observe expected failure
      │
3. GREEN    ──► Implement minimal TypeScript types, service calls, & React components -> verify tests pass
      │
4. REFACTOR ──► Extract cohesive hooks/components, remove duplication, verify a11y & types -> rerun full suite + lint + build
```

### Non-Negotiable Test Quality Standards
- **Test observable behavior, never implementation details:** Query DOM via accessible roles, labels, headings, and alerts (`getByRole`, `getByLabelText`, `findByRole('alert')`) using `@testing-library/user-event` rather than brittle CSS selectors or snapshot blobs.
- **No shallow smoke-only coverage:** Every feature suite must verify permission boundaries (`401`/`403`), form validation, loading/empty/error states, backend `409` conflicts, and disabled double-submission guards.
- **No weakening tests to pass:** Keep assertions faithful to backend DTO schemas (e.g., `Decimal` string prices like `"1499.00"`, `{ tickets }`, `{ seats_to_add }`, and UTC ISO-8601 filters).

---

## 2. Testing Layers & Tooling Boundaries

| Layer | Tools | Scope & Isolation Boundary | What It Proves |
| --- | --- | --- | --- |
| **1. Unit & Utility** | Vitest (`jsdom`) | Pure TypeScript (`errorNormalizer`, `formatPrice`, `dateUtils`, `bookingUtils`) | Exact `Decimal` preview math, timezone-aware ISO filter formatting, FastAPI string vs `422` array error parsing |
| **2. Service & Context** | Vitest + controlled Axios adapter/mocks | `authService`, `eventService`, `bookingService`, `AuthContext` | Bearer header injection, `401` token clearance, `/api/auth/me` hydration on startup, exact query param serialization |
| **3. Component & Page Integration** | Vitest + React Testing Library + `user-event` + MemoryRouter | Full pages with mocked service boundary | Route guards (`ProtectedRoute`, `AdminRoute`), form validation, loading skeletons, empty states, modals, `409`/`422` rendering |
| **4. Real Browser E2E & Responsive** | `@playwright/test` + Chromium *(to be installed in Stage 8)* | **Zero mocks:** Real Vite (`http://localhost:5173`) + Real FastAPI (`http://localhost:8000`) + Real isolated PostgreSQL (`eventra_test_db`) | End-to-end authentication, DB persistence, CORS, concurrency-safe seat updates, `375px–1440px` layout & keyboard accessibility |

### Controlled Mock Tests vs. Real Backend Integration
- In **Layers 2 & 3**, service modules or Axios adapters are mocked with factories matching exact Pydantic response fixtures (`UserResponse`, `EventResponse`, `BookingResponse`, `BookingHistoryResponse`) so tests run deterministically in milliseconds during TDD cycles.
- Mocked RTL tests **do not** prove CORS compatibility, real JWT signing, PostgreSQL constraint behavior, or visual layout rendering—those are proven explicitly in **Layer 4** using live servers backed by `TEST_DATABASE_URL` (`eventra_test_db`), never touching development data in `eventra_db`.

---

## 3. Vitest & RTL Test Matrix (Stages 2–6)

| Stage | Feature / Module | Required Verifications |
| --- | --- | --- |
| **Stage 2** | **Auth, API Client & Guards** | Successful login (`POST /login` + `GET /me`); invalid login (`401`); registration (`201`) & duplicate email (`409`); startup token restore; expired/401 token clearance; logout state reset; `ProtectedRoute` redirect preserving origin; `AdminRoute` denying `customer`; Axios request Bearer attachment & response `401` clearing; normalizing string `detail` & Pydantic `422` array `detail` |
| **Stage 3** | **Public Event Discovery (`/`)** | Initial `GET /api/events` cards; search/filter submission hitting `GET /api/events/search` with exact `name`, `venue`, `category`, timezone-aware `start_date`/`end_date`, `min_price`, `max_price`, `limit`, `offset`; client range validation (`min_price > max_price`); loading skeletons; empty search & filter reset; API error retry; clicking card links to `/events/:id` |
| **Stage 4** | **Event Details & Booking** | Upcoming & past event rendering with genuine `EventResponse` fields only; `404` event view; unauthenticated guest login redirect; quantity bounds (`1..available_seats`); integer price subtotal preview; double-submit lock; successful `POST /api/events/:id/book` `{ tickets }` -> Confirmation page showing backend `unit_price`/`total_price`/`id`; reload recovery path to `/bookings`; backend `409` insufficient seats / started event error + seat refresh |
| **Stage 5** | **My Bookings (`/bookings`)** | `GET /api/bookings/me` loads `CONFIRMED` & `CANCELLED` rows with nested `event` and preserved price snapshots; empty history state; cancel button hidden for cancelled/past events; confirmation modal open/dismiss; cancel confirms `POST /api/bookings/:id/cancel` and refreshes list; `409` error rendered without false state change |
| **Stage 6** | **Admin Dashboard & CRUD** | Dashboard table & upcoming count; customer blocked from admin routes; Create Event (`POST /api/events`) UTC serialization, validation, `409` duplicate code; Edit Event (`PUT /api/events/:id`) prefill & `409` seat-increase rule; Add Seats (`POST /api/events/:id/seats` `{ seats_to_add }`) validation, live total preview & `409` overflow; Delete Confirmation (`DELETE /api/events/:id`) `204` removal vs `409` booking-history conflict |

---

## 4. Real Browser Testing Plan (Stage 8 — Playwright)

### 4.1 Tooling Setup Note (Stage 0 Finding)
Stage 0 confirmed a global Playwright CLI exists on the host, while `@playwright/test` is **not yet installed** inside `frontend/package.json`. In Stage 8, we will:
1. Install `@playwright/test` as a devDependency in `frontend/`.
2. Ensure Chromium binaries are available (`npx playwright install chromium`).
3. Configure `frontend/playwright.config.ts` targeting `http://localhost:5173`, capturing traces/screenshots on failure, and checking console/page errors.

### 4.2 Isolated Live Test Architecture

```text
[Playwright Chromium] ──(http://localhost:5173)──► [Vite Frontend Server]
                                                           │ (Axios / CORS)
                                                           ▼
[Isolated PostgreSQL: eventra_test_db] ◄── [FastAPI Uvicorn :8000]
   (verified != eventra_db; clean seed)        (health: GET /api/health)
```

- **Pre-flight Health Gate:** Confirm `GET http://localhost:8000/api/health` returns `200 {"status": "healthy", "application": "Eventra"}` and Vite serves `http://localhost:5173` (matching backend `CORS_ORIGINS`).
- **Database Safety:** Seed a dedicated admin user and deterministic upcoming events solely inside `eventra_test_db` (`TEST_DATABASE_URL`); never embed admin credentials inside `frontend/src/` and never mutate `eventra_db`.

### 4.3 Mandatory End-to-End Workflows

| Workflow | Verified Steps & Assertions |
| --- | --- |
| **1. Public Discovery** | Load `/` -> verify Eventra branding & nav -> confirm seeded upcoming events render -> search by name/venue & filter by category -> open Event Details page. |
| **2. Registration, Login, Reload & Logout** | Register unique customer on `/register` -> sign in on `/login` -> confirm authenticated navbar -> hard reload browser & verify `GET /api/auth/me` restores session -> log out -> verify `/bookings` denies access & redirects to `/login`. |
| **3. Ticket Booking** | Sign in as customer -> open bookable event -> select valid quantity -> submit -> verify Booking Confirmation displays booking `#id`, `tickets`, `unit_price`, `total_price`, `CONFIRMED` -> open `/bookings` and confirm booking appears. |
| **4. Booking Cancellation** | Click Cancel on eligible confirmed booking -> confirm modal -> verify booking becomes `CANCELLED` & Cancel button disappears -> verify event's `available_seats` increased back on `/events/:id` via real backend. |
| **5. Admin Event Management** | Sign in with dedicated test admin -> access `/admin` -> create new event (`POST /api/events`) -> confirm visible in listing -> edit name/price (`PUT /api/events/:id`) -> add seats (`POST /api/events/:id/seats`) -> verify updated seats -> delete unbooked event (`DELETE /api/events/:id`) -> verify deletion & `409` guard if booked event tested. |
| **6. Authorization & Error Handling** | Customer navigates to `/admin` -> verify access denied -> attempt wrong password login -> attempt invalid quantity / exceeding `available_seats` -> verify real backend error banners display with zero false success indicators. |

---

## 5. Responsive & Accessibility Verification Matrix

Every major route (`/`, `/login`, `/register`, `/events/:id`, `/bookings`, `/admin`, `/admin/events/new`) will be exercised in Playwright across all five required viewport widths:

- **Mobile:** `375x812`, `390x844`
- **Tablet:** `768x1024`
- **Desktop:** `1366x768`, `1440x900`

### Automated & Manual Assertions
- **Zero Horizontal Overflow:** `document.documentElement.scrollWidth <= window.innerWidth` on every audited viewport and modal state.
- **Keyboard & Focus Verification:** Navigate primary nav, search form, booking controls, and modal dialogs via `Tab` / `Shift+Tab` / `Enter` / `Escape`; confirm visible focus outlines.
- **Semantics & Labels:** Every form input paired with a `<label>`, every button has a descriptive accessible name, modals expose `role="dialog"` + `aria-modal="true"`, headings follow logical `h1 -> h2 -> h3` order.
- **Motion & Contrast:** Emulate `prefers-reduced-motion: reduce` cleanly; validate interactive controls avoid clipped text or overlapping actions across mobile/tablet cards.

---

## 6. Quality Gates & Browser Evidence

### 6.1 Required Verification Commands
After completing code changes in each stage and before finishing Phase 7:

- **Frontend Unit & Component Tests:** `npm test` (runs `vitest run`; `npm test -- --run` is equivalent)
- **ESLint:** `npm run lint`
- **TypeScript Strict Check:** `npx tsc -b`
- **Production Bundle:** `npm run build`
- **Playwright Browser Suite (Stage 8+):** `npx playwright test`
- **Backend Regression Verification (unchanged backend):** `pytest --cov=app`, `ruff check .`, `ruff format --check .` (inside `backend/`)

### 6.2 Real Browser Evidence Capture
Save live Chromium screenshots of actual running pages inside `screenshots/phase-7/`:
- `01-home-desktop.png`
- `02-home-mobile.png`
- `03-event-details.png`
- `04-login.png`
- `05-booking-confirmation.png`
- `06-my-bookings.png`
- `07-admin-dashboard.png`
- `08-admin-event-form.png`

Every Playwright run must verify zero uncaught `pageerror` exceptions, zero unexpected browser `console.error` logs, and zero unintended `5xx` network responses.
