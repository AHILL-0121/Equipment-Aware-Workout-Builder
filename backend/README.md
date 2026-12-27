# CoachPlan API

CoachPlan connects the existing Next.js gym portals to a shared PostgreSQL database. Administrators manage the roster, equipment and verified exercise catalogue. Trainers review drafts for their assigned trainees. Trainees see their own approved schedule, history and progress.

## Run locally

Use Python 3.13 and a separate PostgreSQL database or development Supabase project. From the repository root in PowerShell, run

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Edit the local `.env` before running the service. Keep this file private. Generate an independent random signing key using a password manager or `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Store it only in the backend environment.

| Variable | Meaning |
| --- | --- |
| SEED_ADMIN_USERNAME | Private development admin login, required for seeding |
| SEED_ADMIN_PASSWORD | Private development seed password. Remove both seed variables for production |
| APP_NAME | Defaults to CoachPlan |
| APP_ENV | development, test or production. Production is the default if omitted |
| DATABASE_URL | PostgreSQL connection string with URL-encoded credentials |
| JWT_SECRET_KEY | Random secret of at least 32 characters. Rotating it signs out all sessions |
| ACCESS_TOKEN_EXPIRE_MINUTES | 30 by default |
| REFRESH_TOKEN_EXPIRE_DAYS | 7 by default, renewed on rotation |
| FRONTEND_URL | Exact browser origin, locally http://localhost:3000, no trailing slash |
| GYM_TIMEZONE | Asia/Kolkata by default. Set before creating plans |
| ML_MODE | module, api, disabled or development-only mock |
| ML_MODULE | Import path and callable, default `ml:recommend` |
| ML_SERVICE_URL | Full POST URL when using the HTTP adapter |

### Supabase PostgreSQL

In Supabase, open Connect and copy the PostgreSQL URI for the project. The [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres) describes the direct connection and session pooler. Use the session pooler on port 5432 for an IPv4-only host. Use a direct connection where the network supports it. Keep the supplied host, database and username and percent-encode special characters in the password. Example with placeholders only

```dotenv
DATABASE_URL=postgresql://USER:URL_ENCODED_PASSWORD@HOST:5432/postgres?sslmode=require
```

Production requires TLS. Use `sslmode=verify-full` with the appropriate CA where available. SQLAlchemy selects psycopg 3. Each process has five pooled connections plus three overflow slots. Budget for every process and deployment overlap. Automatic prepared statements are disabled.

Migrations create a separate `coachplan` schema and keep the Alembic version table there. Use database credentials that can create and migrate this schema. Keep it outside Supabase's exposed Data API schemas and do not grant access to browser roles. FastAPI applies authorization. No Supabase service key is required.

```powershell
alembic upgrade head
alembic current
alembic check
```

For local simulations set `APP_ENV=development` and the two seed variables in `backend/.env`. See the [setup guide](../docs/SETUP_GUIDE.md) for account management and production rotation.

```powershell
python -m app.db.seed
python -m uvicorn app.main:app --reload --port 8000
```

The seed creates only a missing admin, equipment and verified exercises. Repeated runs preserve existing credentials, catalogue edits and records. Start the [frontend](../frontend/README.md) with `npm run dev`, sign in at `/login` and create trainers and trainees manually at `/admin/users`. Production requires a rotated admin password or a fresh `python -m app.db.admin` bootstrap.

## Architecture and decisions

- `app/main.py` registers the routers, origin checks and sanitized error responses. `core/` handles settings, Argon2id, JWTs and role dependencies.
- `db/` owns the engine and transaction lifecycle. A function-scoped FastAPI dependency commits before returning a successful response and rolls back on exceptions. `models/` defines the 13 relational tables. Timestamps are timezone-aware. UUIDs identify records, while stable public codes such as TRN-101 and EX-001 are used by the forms and ML boundary.
- `schemas/` validates input with Pydantic v2 and rejects unknown fields. `repositories/access.py` scopes ownership and audit lookups. `services/` validates plans, integrates recommendations, applies catalogue changes and computes adherence.
- Each trainee has one plan. Every saved edit creates a version. Draft, approved and historical schedules include server-built snapshots so later catalogue edits cannot rewrite past prescriptions. Normalized items support inventory impact queries. A composite foreign key ensures the active pointer belongs to its plan. Partial unique indexes enforce one open draft and at most one current active or paused version.
- For this single gym, PostgreSQL transaction advisory locks serialize related writes across workers. An approval checks the requested version, current assignment, experience, confirmed restrictions, catalogue and inventory, retires the previous current version and records review and audit entries in one commit. A competing approval returns 409. Slow ML calls run outside the write lock and the API checks session, profile and plan state again afterwards.
- Rejecting a draft leaves the active pointer unchanged. Revising creates a new draft. Inventory outages, exercise metadata changes, deactivation and changes to training constraints pause affected execution. Restoring equipment alone never reactivates a plan. A trainer must review a new version. If the old prescription is incompatible, use manual drafting or a new recommendation. Reassignment transfers review authority and retains prior sign-offs.
- The server rotates refresh JWTs under a row lock and stores only their digests. Both JWTs travel in HttpOnly, SameSite=Lax cookies with Secure enabled in production. Every access request checks live session and account state. Password changes revoke prior sessions. The client retries one refresh on 401. All writes require `X-CoachPlan: 1` and browser origins must match the configured frontend. Local Swagger also permits its own origin. Validation responses omit input values.

## HTTP reference

All paths below are under `/api`. Use JSON and retain response cookies. The typed client reads the role dashboard on sign-in, after changes, on focus and once per minute. It holds unsaved builder edits in memory. Each dashboard aggregates only the authorized roster and returns the lists, chart points and plan maps consumed by that portal.

| Scope | Routes and payloads |
| --- | --- |
| Public | GET /health checks database access. POST /auth/login takes a username or generated ID in `username`, plus `password` |
| Session | POST /auth/session restores a session or returns JSON null for guests. GET /auth/me requires authentication. POST /auth/refresh and /auth/logout use cookies. POST /auth/change-password takes current_password and new_password |
| Admin | GET /admin/dashboard, /admin/dashboard?summary=true, /admin/roster, /admin/choices, /admin/users, /admin/trainers, /admin/trainees. POST /admin/users takes a flat role-specific account including password (legacy passcode is accepted). Trainer fields include id, title, credentials and optional facility. Trainees supply the seven constraints below and optional assigned_trainer_id. Both supply name, username, gender and optional email |
| Admin accounts | GET, PATCH or DELETE /admin/users/{code} for a trainer or trainee. PATCH is_active to deactivate or reactivate and new_password to reset credentials. DELETE archives and accepts ?reassign_to=COACH-02. POST /admin/assign-trainer takes trainee_id and trainer_id |
| Trainer | GET /trainer/dashboard, /trainer/trainees, /trainer/trainees/{code} and /trainer/trainees/{code}/progress. PATCH /trainer/trainees/{code} updates constraints or gender. POST /trainer/feedback/{log_id}/review acknowledges feedback |
| Builder | POST /workouts/generate with the saved constraints. POST /workouts/manual-draft with trainee_id and schedule. GET /workouts/{plan_id} returns the latest version. GET /workouts/{plan_id}/versions returns full snapshots newest first |
| Review | PATCH /workouts/{plan_id}/draft takes version_id and days. POST /workouts/{plan_id}/approve, /reject or /revise takes version_id. Rejection and revision also require reason |
| Trainee | GET /trainee/dashboard, /trainee/profile, /trainee/workout/active, /trainee/workout/today, /trainee/workout/history and /trainee/progress. PATCH /trainee/profile accepts profile fields only |
| Sessions | POST /trainee/workout/log takes version_id, day_number, status (Completed or Missed) and optional feedback. POST /trainee/workout/feedback takes log_id and feedback. Feedback uses difficulty_rating, joint_discomfort, request_alternative and note_category |
| Equipment | GET /equipment with optional available boolean. Admin POST /equipment, PATCH or DELETE /equipment/{uuid}. DELETE marks it unavailable and returns affected_plan_ids |
| Exercises | GET /exercises supports q, equipment and experience_level. Admin POST /exercises, PATCH or DELETE /exercises/{code}. DELETE withdraws verification. PATCH is_verified to restore it after checking metadata |

401 indicates expired or missing authentication, 403 a role or request-origin violation, 404 an unavailable or out-of-scope record, 409 a conflicting state, 422 invalid data and 503 an unavailable dependency. An empty active plan is JSON null.

### Schedule and adherence

The existing intake specifies a weekly count without weekdays. Day one is the approval date. For zero-based day index i and n training days, the offset is floor(7 × i / n) in a repeating seven-day cycle. Three sessions fall on offsets 0, 2 and 4. A new approval starts a fresh cycle. Only today's scheduled active version can receive a log. A trainee and local date form a unique session key. Matching retries return the original record. Conflicting retries receive 409.

Adherence is completed divided by scheduled sessions due through today, times 100. Zero scheduled sessions yield zero with an explicit scheduled count. An unlogged day becomes missed after local midnight. Paused and retired intervals stop accruing sessions on their end date. Existing logs survive same-day changes. Dashboard statistics include all-time counts, Monday-based weekly and calendar-month percentages, and six weekly Recharts points. Streak counts consecutive completed scheduled sessions.

## Samson's ML boundary

The repository contained no ML module. The following response contract is the adapter's proposed interface pending confirmation with Samson. The request is fixed. Save the profile first and send exactly these fields

```json
{
  "trainee_id": "TRN-101",
  "experience_level": "intermediate",
  "goals": "strength",
  "restrictions": ["shoulder_injury"],
  "restriction_data_confirmed": true,
  "available_equipment": ["dumbbell", "bench"],
  "days_per_week": 3
}
```

Levels are beginner, intermediate and advanced. Goals are hypertrophy, strength and endurance. Restriction tags are knee_injury, shoulder_injury, lower_back_injury, elbow_injury and wrist_injury. Equipment keys are bodyweight, dumbbell, barbell, bench, cable_machine, leg_press_machine, kettlebell and resistance_band. Days must be an integer from 1 through 7. False confirmation blocks generation. No names, emails, passwords or gender leave this boundary.

- In module mode install Samson's separate package in the backend environment and configure `ML_MODULE=package.module:callable`. The synchronous callable receives a single dictionary and returns a dictionary.
- In api mode set `ML_SERVICE_URL` to the full trusted endpoint. The adapter posts JSON with a ten-second HTTP timeout. Use HTTPS in production.
- In disabled mode the service supports manual drafts and returns 503 for generation. Mock mode uses a fixed EX-001 fixture labelled DEVELOPMENT MOCK and is forbidden in production.

Example response for a **one-day** profile

```json
{
  "status": "success",
  "rationale": "Trainer review requested",
  "safety_flags": [],
  "days": [{
    "day_number": 1,
    "day_label": "Day 1",
    "focus": "Training",
    "estimated_minutes": 30,
    "exercises": [{"exercise_id":"EX-001","sets":3,"reps":"8-10","rpe":6,"rest_seconds":60}]
  }]
}
```

Supply one non-empty day per requested training day in order. A manual schedule uses the same object without status. An abstention returns `{"status":"abstained","missing_information":["Confirm restrictions"]}` without a plan write. Invalid service responses return 503. Invalid catalogue IDs or schedules fail validation. The trainer may retry or draft manually. Profile saves are separate transactions, so a saved constraint change can pause a prior plan even when generation fails.

## Verification

Create a **disposable local PostgreSQL database named coachplan_test**. The tests truncate the 13 application tables between cases. They refuse other database names and remote hosts. Never point the test environment at a shared project. In a new PowerShell terminal with the backend virtual environment active and a disposable local database created, run

```powershell
$env:TEST_DATABASE_URL = "postgresql://USER:ENCODED_PASSWORD@127.0.0.1:5432/coachplan_test"
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:APP_ENV = "test"
$env:JWT_SECRET_KEY = python -c "import secrets; print(secrets.token_urlsafe(48))"
alembic upgrade head
alembic check
python -m pytest -q
```

Tests cover roles, ownership, cookies, rotation, validation, adapter outcomes, manual edits, catalogue changes, log deduplication, concurrency, rollback and soft deletion. For future schema changes run `alembic revision --autogenerate -m "description"` and review the SQL before upgrading. A downgrade to base removes application tables. Use it only on a disposable database.

## Render and Vercel

1. Push the reviewed project to your GitHub repository without environment files or test artifacts. Connect the repository to Render and review the [Blueprint](../render.yaml) against the [Render Blueprint reference](https://render.com/docs/blueprint-spec). Confirm the service name and plan before creating it.
2. Supply the TLS Supabase DATABASE_URL and exact HTTPS FRONTEND_URL. Render generates the signing secret. The Docker service builds from backend, runs Alembic under a migration lock, then starts Uvicorn on PORT. Its health path is /api/health. For a local container build run `docker build -t coachplan-api .` from backend.
3. Create the initial admin through the trusted CLI. Avoid production seeding. The Blueprint defaults to disabled ML. When the contract is verified, configure ML_MODE=api and ML_SERVICE_URL together and redeploy.
4. In Vercel set the root directory to frontend, NEXT_PUBLIC_API_URL to `/` and API_INTERNAL_URL to the Render HTTPS origin without any path. Next rewrites /api/* to Render, keeping cookies on the frontend origin. Rebuild. Use the exact corresponding Vercel origin on Render. Check login, refresh, logout and both role boundaries in staging before onboarding members.

### Operational limits

This implementation targets a single gym. Writes serialize briefly and dashboards read full authorized history. Load test before expanding to many gyms, add pagination and move migration privileges to a release process if needed. Configure rate limits at the deployment edge, backup retention and monitoring before live traffic. Clean up expired refresh rows according to the deployment's retention policy. Module calls run synchronously, so use the HTTP adapter for isolation. Exercise tags and trainer review provide workflow checks without a medical guarantee. Real ML compatibility, hosted database connectivity, the Docker image and live deployment require separate environment verification.

## Dashboard queries and authentication

The role dashboards require a valid session. The admin overview uses the summary query. Use `/api/admin/roster` with page, size, q, role and status for account browsing. The original full endpoints remain available. Migration `da6f521906ab` adds an index for the live roster. Use the usual Alembic upgrade before starting the revised code.

The trainee dashboard supplies `week` and `todayDay` only for the current approved, active version. Dates are evaluated in `GYM_TIMEZONE`. A paused plan returns its pause reason and an empty schedule. The recommendation request and review process are unchanged.

Account creation accepts a username and a temporary password. The database assigns `user_code`. Both login identifiers are trimmed and compared case-insensitively. New trainer and trainee accounts and admin resets require `current_password`, `new_password` and `confirm_password` at `/api/auth/change-password` before any business API can run. See the [Phase 4 guide](../docs/PHASE4_AUTH.md). The admin can replace an invalid hash by editing the account and setting a new password. An inactive user also needs activation.
