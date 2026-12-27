# CoachPlan Setup & Installation Guide

Step-by-step instructions to run CoachPlan locally (Windows PowerShell commands shown first, with macOS/Linux equivalents where different).

---

## 1. Prerequisites

- **Git**
- **Python `3.13`** (matches `backend/Dockerfile`)
- **Node.js `20+` LTS** and **npm**
- **PostgreSQL 15+** or a **Supabase PostgreSQL** project (plus an optional local `coachplan_test` PostgreSQL DB for running `pytest`)
- **Docker** (optional, for running the containerized backend)

---

## 2. Clone the Repository

```powershell
git clone https://github.com/AHILL-0121/Equipment-Aware-Workout-Builder.git
cd Equipment-Aware-Workout-Builder
```

---

## 3. Backend Setup (`backend/`)

### 3.1 Create & Activate Virtual Environment
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```
*(macOS/Linux: `source .venv/bin/activate`; Windows CMD: `.venv\Scripts\activate.bat`)*

### 3.2 Install Dependencies
```powershell
pip install -r requirements.txt
```

### 3.3 Configure Environment Variables
```powershell
Copy-Item .env.example .env
```
*(macOS/Linux: `cp -n .env.example .env`)*

Generate a strong JWT secret (32+ chars):
```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Populate `backend/.env` privately (never commit this file):
```dotenv
APP_NAME=CoachPlan
APP_ENV=development
DATABASE_URL=postgresql://USER:URL_ENCODED_PASSWORD@HOST:5432/postgres?sslmode=require
JWT_SECRET_KEY=<generated-random-secret>
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
FRONTEND_URL=http://localhost:3000
ML_MODE=rule_based
ML_SERVICE_URL=
ML_MODULE=ml:recommend
ML_FALLBACK_TO_RULES=false
GYM_TIMEZONE=Asia/Kolkata
SEED_ADMIN_USERNAME=<your-local-admin-username>
SEED_ADMIN_PASSWORD=<your-private-dev-password>
```

> **Supabase tip:** In Supabase, open **Connect** and copy the **Session Pooler** URI (port `5432`) if your machine uses IPv4. URL-encode special characters in the password (e.g., `@` → `%40`).

### 3.4 Prepare an isolated development database

Before running any command, verify that `DATABASE_URL` points to an empty local database. Use the [migration procedure](DATABASE.md#4-alembic-migration-workflow) for an existing installation. The Phase 4 application expects `f31ac48e2b07`. Never run this seed against an active installation.

```powershell
alembic upgrade head
alembic current
python -m app.db.seed
```
`seed.py` creates the initial admin account (only if none exists), 8 canonical equipment types, and 20 verified exercises inside the `coachplan` schema.

For automated tests, keep `TEST_DATABASE_URL` on a separate disposable `coachplan_test` at `127.0.0.1` or `localhost`. Do not share it with a manual review database. Run `alembic upgrade head` on that test database before pytest. The test fixtures truncate application tables.

### 3.5 Start the FastAPI Server
```powershell
uvicorn app.main:app --reload --port 8000
```

Verify the backend:
- Health check: `http://localhost:8000/api/health` → `{"status":"ok"}`
- Swagger UI: `http://localhost:8000/docs`
- OpenAPI JSON: `http://localhost:8000/openapi.json`

---

## 4. Frontend Setup (`frontend/`)

Open a **second terminal** at the repository root:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
```
*(macOS/Linux: `cp .env.example .env.local`)*

Verify `frontend/.env.local` contains (no trailing `/api`):
```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Start the Next.js development server:
```powershell
npm run dev
```

Open `http://localhost:3000/login` in your browser. Enter your username or generated user ID and password. Only an admin creates accounts. A temporary password leads to `/change-password` before dashboard access.

> **Hostname consistency:** Keep both browser and backend on `http://localhost` (do not mix `localhost` and `127.0.0.1`), otherwise `SameSite=Lax` auth cookies and CORS `Origin` checks will not match.

---

## 5. Production Frontend Proxy (Vercel + Render)

- Set `frontend` as the Vercel project root.
- Set `NEXT_PUBLIC_API_URL=/` and `API_INTERNAL_URL=https://<your-backend-origin>` so `next.config.ts` rewrites `/api/:path*` to FastAPI as first-party requests.
- Set `FRONTEND_URL=https://<your-frontend-origin>` on FastAPI, `APP_ENV=production`, `sslmode=require` on `DATABASE_URL`, and remove `SEED_ADMIN_*` variables.
- Run `python -m app.db.admin` once interactively instead of `seed.py`.

---

## 6. Running Tests & Checks

### Frontend
```powershell
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```
*(Note: `next build` fetches Google Fonts `Plus Jakarta Sans` and `JetBrains Mono` at build time.)*

### Backend
Backend `pytest` requires a disposable local PostgreSQL database named **`coachplan_test`** on `127.0.0.1` or `localhost`:
```powershell
cd backend
$env:TEST_DATABASE_URL = "postgresql://USER:ENCODED_PASSWORD@127.0.0.1:5432/coachplan_test"
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:APP_ENV = "test"
$env:JWT_SECRET_KEY = python -c "import secrets; print(secrets.token_urlsafe(48))"
alembic upgrade head
alembic check
python -m pytest -q
```

---

## 7. Troubleshooting Common Issues

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| `403 Invalid origin or missing X-CoachPlan header` | Calling `POST`/`PATCH`/`DELETE` without `X-CoachPlan: 1` or from a mismatched origin | Include header `X-CoachPlan: 1`, use Swagger UI on the same host, and ensure `FRONTEND_URL` matches the browser origin exactly (no trailing slash). |
| `401 Session expired` right after login | Mixed `localhost` vs `127.0.0.1` or `APP_ENV=production` over HTTP | Use `http://localhost:3000` and `http://localhost:8000` consistently and set `APP_ENV=development` locally (`Secure` cookies require HTTPS). |
| `503 Database unavailable` / DNS error | Bad `DATABASE_URL`, unencoded password characters, or IPv6-only direct host | Use Supabase Session Pooler URI (port `5432`), URL-encode special password characters, and verify network access. |
| `409 Equipment unavailable` on old draft generation | Backend running older code in memory before restarting | Restart `uvicorn` with `--reload` and verify `ML_MODE=rule_based` or updated `ml_service.py`. |
| `503` on `/api/workouts/generate` | `ML_MODE=module` / `api` configured without Samson's module/service running, or `ML_MODE=disabled` | Set `ML_MODE=rule_based` (or `ML_FALLBACK_TO_RULES=true`) for full-stack testing, or use manual drafting in Workout Builder. |
| `next build` fails fetching fonts | Offline environment or blocked Google Fonts access | Run `npm run build` in an environment with outbound HTTPS access. |
| `pytest` aborts immediately in `conftest.py` | `TEST_DATABASE_URL` missing or not pointing to local `coachplan_test` | Create a local disposable PostgreSQL DB named `coachplan_test` and export `TEST_DATABASE_URL`. |
