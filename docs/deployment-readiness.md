# Eventra — Production Deployment Readiness Guide

> **Scope:** Readiness audit and operational blueprint prepared before deployment. No application infrastructure is deployed during Phase 8.

---

## 1. Recommended Deployment Architecture

Eventra uses a decoupled three-tier web architecture. Because the backend runs FastAPI + synchronous SQLAlchemy + PostgreSQL row-level transactions (`SELECT ... FOR UPDATE`), hosting the frontend and backend on dedicated platform tiers fits the existing design cleanly without rewriting FastAPI into serverless functions:

```text
[Vercel Global Edge CDN]           [Dedicated Python Web Host]          [Managed PostgreSQL 16]
  frontend/dist (React SPA)  ───►   Uvicorn / FastAPI (:8000)   ───►    Production Eventra DB
  VITE_API_BASE_URL                 Alembic migrations (CLI)            Connection Pool + SSL
```

- **Frontend Hosting:** **Vercel** (static Vite SPA output from `frontend/dist`).
- **Backend Hosting:** A dedicated Python ASGI container/service host (e.g., Render, Railway, Fly.io, Cloud Run, or a VPS running Uvicorn) capable of persistent PostgreSQL connections and multi-worker/async I/O.
- **Database Hosting:** A managed **PostgreSQL 16** service (e.g., Neon, Supabase Postgres, RDS, Render Postgres, or Railway Postgres) using a dedicated production database separate from local `eventra_db` and isolated `eventra_test_db`.

---

## 2. Frontend Readiness (Vercel)

### Verified Build Setup (`frontend/`)
- **Build Command:** `npm run build` (`tsc -b && vite build`)
- **Output Directory:** `dist` (`frontend/dist`)
- **Verified Production Bundle:** `index.html`, hashed CSS/JS modules under `/assets/*`
- **API URL Configuration:** `frontend/src/services/api.ts` reads `import.meta.env.VITE_API_BASE_URL` cleanly via `resolveApiBaseUrl()` and strips trailing slashes.
  - Note: `DEFAULT_API_BASE_URL = 'http://localhost:8000'` is only a local development fallback. **You MUST set `VITE_API_BASE_URL` in Vercel Production & Preview Environment Variables** before deploying so the compiled browser bundle never falls back to `localhost:8000`.
- **Browser Exposure Safety:** No database credentials, JWT secrets, or private keys appear in `VITE_*` variables or anywhere in `frontend/src/`.

### Required Vercel Routing Configuration (React Router SPA)
`frontend/src/App.tsx` uses `BrowserRouter` with nested dynamic and protected routes (`/events/:eventId`, `/bookings`, `/bookings/confirmation`, `/admin`, `/admin/events/new`, `/admin/events/:eventId/edit`, `/admin/events/:eventId/seats`).

Without an SPA rewrite rule, Vercel's static CDN returns **404 Not Found** if a user refreshes or directly opens any non-root route (e.g., `/events/1` or `/bookings`).

**Smallest required configuration (`frontend/vercel.json`)** to add when configuring the Vercel project (assuming Vercel **Root Directory** is set to `frontend`):

```json
{
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

---

## 3. Backend Hosting Requirements (`backend/`)

- **ASGI Entry Point:** `app.main:app` (defined in `backend/app/main.py`).
- **Recommended Production Startup Command:**
  ```bash
  uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
  ```
- **Why Separate Hosting Is Required (Not Vercel Serverless):**
  - FastAPI + SQLAlchemy synchronous `SessionLocal` pooling (`app/database/session.py` with `pool_pre_ping=True`) and `SELECT ... FOR UPDATE` row locks rely on predictable PostgreSQL connection lifecycles rather than ephemeral per-request serverless cold starts.
  - Converting FastAPI into Vercel Python Functions is unnecessary and out of scope for the current architecture.
- **Logging & Observability:** Configure structured container stdout/stderr logging and monitor HTTP `4xx`/`5xx` counts and `/api/health` availability at the hosting layer.

---

## 4. PostgreSQL Requirements

- **Version:** PostgreSQL **16** (matching `docker-compose.yml` `postgres:16-alpine` and local test baseline).
- **Driver / Connection Format:** Synchronous `psycopg2-binary` driver (`postgresql://<user>:<password>@<host>:<port>/<database>?sslmode=require` as required by the managed provider).
- **Database Isolation:**
  - Never deploy using `eventra_test_db` (reserved strictly for automated tests that drop/recreate tables).
  - Never expose local `eventra_db` credentials to hosted platforms. Create a clean managed production database.
- **Connection Pooling:** SQLAlchemy's default `QueuePool` (`pool_pre_ping=True`) handles concurrent seat-locking transactions cleanly; keep total worker `max_overflow` + `pool_size` well within the managed PostgreSQL connection limit.

---

## 5. Required Environment Variables

### Frontend (Vercel Project Settings)

| Variable | Required | Value Format / Example |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Yes | `https://<production-backend-domain>` (no trailing slash) |

### Backend (FastAPI Host Environment)

| Variable | Required | Validation / Notes |
| --- | --- | --- |
| `APP_NAME` | Optional (`Eventra`) | Application display name |
| `APP_ENV` | Recommended | `production` |
| `DATABASE_URL` | Yes | `postgresql://<db_user>:<db_password>@<db_host>:5432/<prod_db>?sslmode=require` |
| `JWT_SECRET_KEY` | Yes | Strong random secret (`>= 32` bytes, `>= 8` unique chars, never placeholder strings — enforced by `validate_jwt_settings()` in `app/core/config.py`) |
| `JWT_ALGORITHM` | Optional (`HS256`) | Must remain `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Optional (`30`) | Integer between `1` and `43200` |
| `CORS_ORIGINS` | Yes | JSON array matching exact Vercel origin(s), e.g. `["https://<your-app>.vercel.app"]` |

*(Do NOT define `TEST_DATABASE_URL` inside the production backend environment.)*

---

## 6. CORS Configuration Requirements

In `backend/app/main.py`:

```python
application.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

- Because `allow_credentials=True` is enabled, **never use `"*"` wildcard origins** in `CORS_ORIGINS`.
- Configure `CORS_ORIGINS` strictly with exact HTTPS origin strings (for example `["https://<production-frontend-domain>"]` plus custom domain if applicable, without trailing slashes).

---

## 7. Database Migration & Initial Admin Provisioning Steps

Before routing public traffic to the production backend:

1. Verify `DATABASE_URL` points to the clean managed production database (NOT `eventra_test_db`).
2. Run Alembic migrations from `backend/`:
   ```bash
   alembic upgrade head
   alembic current
   ```
3. Confirm schema tables (`users`, `events`, `bookings`, `alembic_version`) exist with all PostgreSQL check constraints active.
4. Provision the initial admin user securely in the production database (public `POST /api/auth/register` intentionally restricts all new accounts to `role="customer"`).

---

## 8. Health-Check Verification

Verify the live backend after startup:

```bash
curl -fsS https://<production-backend-domain>/api/health
```

Expected response (`200 OK`):

```json
{"status":"healthy","application":"Eventra"}
```

---

## 9. Production Smoke-Test Checklist

Run after both Vercel and FastAPI deployments are live:

1. **Public Discovery & SPA Routing:** Open `https://<production-frontend-domain>/`, search/filter events, open `/events/<id>`, and **hard-refresh the browser** directly on `/events/<id>` and `/login` to verify Vercel SPA rewrites work without `404`.
2. **CORS Check:** Confirm zero CORS console errors on `OPTIONS`/`GET`/`POST` requests from the Vercel domain to the backend domain.
3. **Auth & Session Persistence:** Register a smoke-test customer -> sign in -> hard-refresh to verify `/api/auth/me` restores session -> sign out.
4. **Booking & Cancellation Flow:** Book a ticket on a safe verification event -> confirm seat decrement -> cancel in `/bookings` -> confirm `CANCELLED` status and seat restoration.
5. **Admin Boundary Verification:** Confirm customer account cannot access `/admin`; verify admin account can load `/admin`.

---

## 10. Security Considerations & Deployment Risks

- **JWT Secret Enforcement:** If `JWT_SECRET_KEY` is weak, short (`< 32` bytes), or uses known placeholders, `validate_jwt_settings()` raises `InvalidJWTConfigurationError` on login/token generation (`app/core/config.py`). Generate a fresh `secrets.token_urlsafe(48)` secret for production.
- **No `TEST_DATABASE_URL` in Production:** Never point test commands against production databases.
- **HTTPS Enforcement:** Serve both Vercel frontend and FastAPI backend strictly over HTTPS in production so `Authorization: Bearer <jwt>` headers remain encrypted in transit.
- **Token Storage Tradeoff:** Frontend stores JWTs in `localStorage` (`frontend/src/services/tokenStorage.ts`), so keeping dependencies patched and avoiding unsafe HTML injection remains important.
- **Cold-Start / Free-Tier Latency:** If deployed to a sleeping free-tier backend container, the initial request after idle sleep may exceed Axios's `10000ms` (`timeout: 10000` in `frontend/src/services/api.ts`) until the container wakes.
