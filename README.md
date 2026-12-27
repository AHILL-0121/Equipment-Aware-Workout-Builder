# CoachPlan: Equipment-Aware Workout Builder

> **Problem Statement:** PS-16 · Builstry Services Technical Simulation, Batch 01 (14–27 December 2026)  
> **Repository:** `AHILL-0121/Equipment-Aware-Workout-Builder`

## 1. Project Overview

**CoachPlan** is a role-isolated, equipment-aware personal training workout builder and gym operations platform built with **Next.js (App Router)**, **FastAPI**, **Supabase PostgreSQL**, and a standalone Python **AI/ML recommendation service** (`aiml_service/`).

The application connects **Gym Administrators**, **Trainers**, and **Trainees** around a shared relational database (`coachplan` schema), enforcing structured equipment, injury, and human-in-the-loop approval gates before any workout plan becomes visible to a trainee.

---

## 2. Problem Statement

Generic workout generators often prescribe exercises without accounting for available gym equipment, live station outages, trainee experience level, or injury restrictions. Publishing automated suggestions directly to trainees without trainer oversight also risks assigning unsuitable or contraindicated movements.

---

## 3. Proposed Solution

CoachPlan enforces safety and operational checks across every layer:

1. **Strict Enum Constraints:** Trainee profiles use validated dropdown and multi-select enums (no free-text tags) for `experience_level`, `goals`, `restrictions`, `available_equipment`, `days_per_week`, and `restriction_data_confirmed`.
2. **Server-Side Equipment & Injury Filtering:** The backend normalizes equipment names, requires all equipment for multi-equipment exercises to be both selected and operational in PostgreSQL, and uses fail-closed contraindication filtering (exercises with missing or invalid metadata are excluded).
3. **Modular AI/ML Recommendation Boundary:** Confirmed constraints route through `backend/app/services/ml_service.py` to `aiml_service` (HTTP API mode), an external Python module, or a deterministic rule-based generator (`rule_based` / dev-only `mock`). Drafts are labeled with their generation source.
4. **Mandatory Trainer Approval:** Trainees see and log only the currently `ACTIVE` trainer-approved version. Drafts, revisions, rejected versions, and paused plans remain hidden from trainees.
5. **Automatic Safety Pauses:** Marking equipment `Out of Service`, changing exercise safety metadata, withdrawing verification, or changing trainee constraints pauses affected `ACTIVE` plans until a trainer reviews and approves a new version.

---

## 4. Existing Application Features

- **Digital Training Notebook UI:** Unified notebook sign-in page (`/login`) with local SVG artwork (`frontend/public/notebook/`), consistent palette/typography, and responsive layouts across desktop and mobile viewports.
- **Cookie-Based Authentication & RBAC:** One sign-in form for every role, Argon2id password hashing, HS256 JWT `HttpOnly` cookies, rotating SHA-256 hashed refresh sessions, `X-CoachPlan: 1` header + exact `Origin` CSRF validation, and password change/reset with immediate session revocation.
- **Production Startup Guards:** `APP_ENV=production` rejects empty/weak JWT keys, development seed credentials, non-HTTPS `FRONTEND_URL`/`ML_SERVICE_URL`, `mock` ML mode, missing PostgreSQL TLS (`sslmode`), and active accounts still marked `development_only`.
- **Full Audit & Version History:** Immutable workout plan version snapshots, trainer review decisions, and server-side audit logs.
- **Account & Modal Stability:** Searchable, paged admin roster with retained modal state across debounced search queries so in-progress edits are not reset while typing.

---

## 5. Technology Stack

Verified directly against `frontend/package.json`, `backend/requirements.txt`, `aiml_service/requirements.txt`, and `backend/Dockerfile`:

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js `16.5.2` (App Router, Turbopack, `cacheComponents`, `partialPrefetching`), React `19.3.1`, TypeScript `^5` (strict), Tailwind CSS `4.3.3`, TanStack Query `^5.108.9`, React Hook Form `^7.93.0`, Zod `^4.6.7`, Recharts `^3.11.3`, Motion `^15.0.3`, Lucide React `^1.93.0` |
| **Backend** | Python (`3.13-slim` in Docker; tested locally on `3.14.0`), FastAPI `0.168.3`, Uvicorn `0.58.0`, Pydantic `2.14.4`, `pydantic-settings` `2.16.4`, `httpx` `0.29.0`, `tzdata` `2026.6` |
| **Database & ORM** | Supabase PostgreSQL (dedicated `coachplan` schema), SQLAlchemy `2.0.59`, Alembic `1.20.1`, `psycopg[binary]` `3.3.10` |
| **AI/ML Service** | Standalone Python FastAPI engine (`aiml_service/`): FastAPI, Uvicorn, Pydantic v2, `httpx`, deterministic safety filter + weighted ranker + workout assembler |
| **Auth & Security** | `PyJWT` `2.15.1` (HS256), `argon2-cffi` `25.1.0`, `HttpOnly` + `SameSite=Lax` cookies (`Secure` in production), `X-CoachPlan: 1` + `Origin` checks |
| **Testing & Tooling** | Backend: `pytest` `9.2.0` + `TestClient`. AI/ML: Python `unittest`. Frontend: `tsc --noEmit`, ESLint (`eslint-config-next` `16.5.2`), `next build` |
| **Local Orchestration & Container** | PowerShell launchers (`start-coachplan.ps1`, `stop-coachplan.ps1`) and `backend/Dockerfile` (non-root `coachplan` user) |

---

## 6. System Architecture

```mermaid
flowchart LR
    Browser["Browser Client (Admin, Trainer, Trainee)"]
    Frontend["Next.js 16 App Router (frontend/)"]
    Proxy["Optional /api rewrite (API_INTERNAL_URL)"]
    API["FastAPI Backend (backend/, 51 operations)"]
    Gen["Generation Pipeline (workout_generator.py + ml_service.py)"]
    DB[("Supabase PostgreSQL (coachplan schema, 13 tables)")]
    AIML["PS16 AI/ML Service (aiml_service/, port 8001)"]

    Browser -->|"HTTP(S) + HttpOnly cookies"| Frontend
    Frontend -->|"Direct API URL or /api proxy"| Proxy
    Proxy -->|"JSON + X-CoachPlan: 1"| API
    API <-->|"SQLAlchemy 2.0 + psycopg 3"| DB
    API -->|"Validated constraints + eligible DB pool"| Gen
    Gen -->|"POST /recommend (runtime catalog)"| AIML
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed authentication, RBAC, and workout generation sequence diagrams.

---

## 7. Project Folder Structure

```text
Equipment-Aware-Workout-Builder/
├── frontend/                   # Next.js 16 App Router application (Admin, Trainer, Trainee, Login)
│   ├── public/notebook/        # Digital Training Notebook SVG illustrations
│   └── src/
│       ├── app/                # Route pages (/login, /admin/*, /trainer/*, /trainee/*)
│       ├── components/         # Shared UI, forms, charts, modals, motion primitives, AppShell
│       └── lib/                # API client, Zod schemas, TanStack Query options, progress types
├── backend/                    # FastAPI REST API (42 paths / 51 operations)
│   ├── alembic/versions/       # Linear migrations (c78cc4eaeb32 -> b8c3d592a1e4 -> da6f521906ab -> f31ac48e2b07)
│   ├── app/
│   │   ├── api/routes/         # auth, accounts, catalogue, workouts, trainee, dashboard
│   │   ├── core/               # config, security (Argon2id/JWT), RBAC dependencies
│   │   ├── db/                 # SQLAlchemy session, models base, dev seed, CLI admin bootstrap
│   │   ├── models/             # 13 ORM tables in coachplan schema
│   │   ├── repositories/       # Ownership scoping and audit logging
│   │   ├── schemas/            # Strict Pydantic v2 request/response contracts
│   │   └── services/           # accounts, catalogue, workouts, workout_generator, ml_service, progress, trainer_progress
│   ├── tests/                  # pytest API, account, contract, AI/ML adapter, and trainer progress tests
│   └── Dockerfile              # Production backend container (non-root user)
├── aiml_service/               # Standalone PS16 AI/ML recommendation service (Samson A)
│   ├── app.py                  # FastAPI transport (/health, /recommend)
│   ├── engine.py               # Hard safety filters, explainable ranker, draft assembler
│   ├── schemas.py              # Locked JSON request/response Pydantic models
│   ├── data/exercises.json     # Standalone 32-exercise seed dataset
│   └── tests/                  # 23 unittest cases
├── ai/                         # Reserved placeholder directory
├── docs/                       # Supporting technical documentation suite
├── start-coachplan.ps1         # Integrated Development / Production-frontend launcher
├── stop-coachplan.ps1          # Verified process-tree shutdown script
├── .env.example                # Root env placeholder template
├── AI_USAGE.md                 # AI tool usage record
└── README.md
```

---

## Signing in

Open [CoachPlan](http://localhost:3000/login). Enter your **User ID or Username** and password. The server reads your role from your account. An existing session takes you straight to your workspace or the required password change. Old role-specific bookmarks redirect to the same form.

| Role | Example sign-in ID | Workspace |
| --- | --- | --- |
| Admin | `ADM101` | `/admin` |
| Trainer | `TRAINER101` | `/trainer` |
| Trainee | `TRAINEE101` | `/trainee` |

Each role has a separate counter starting at 101. Existing profile codes such as `COACH-01` and `TRN-101` still identify workout and assignment records. The new login ID appears in People, in the creation confirmation and under your name in navigation.

Admins create accounts and supply an individual temporary password. On first sign-in, or after an admin reset, choose a different password and confirm it at `/change-password`. The server blocks workspace requests until that succeeds. Existing accounts retain their passwords. See the [walkthrough and flowchart](docs/PHASE4_AUTH.md) and [user guide](docs/USER_GUIDE.md).

## 8. Admin Portal Functionalities

Routes: `/admin`, `/admin/users`, `/admin/equipment`, `/admin/exercises`

- Summary overview of roster counts, equipment availability, and active plan conflicts.
- Searchable, paginated user roster (`/admin/users`) to create trainer and trainee accounts, edit profiles, reset passwords (revoking prior sessions), activate/deactivate accounts (requiring trainee reassignment for trainers with assigned members), archive accounts, and assign trainees to trainers.
- Equipment inventory management (`/admin/equipment`) covering all 8 canonical types, unit counts, zones, maintenance notes, and `Available` / `Out of Service` toggles that automatically pause impacted `ACTIVE` plans.
- Verified exercise catalogue CRUD (`/admin/exercises`) with equipment mapping, contraindications, coaching metadata, and verification toggle.

---

## 9. Trainer Portal Functionalities

Routes: `/trainer`, `/trainer/builder`, `/trainer/catalog`, `/trainer/progress`

- Assigned trainee roster with search, pending-draft filters, and constraint intake form showing live compatible exercise count.
- Draft workout generation via the configured AI/ML service (`POST /api/workouts/generate`) or manual draft creation (`POST /api/workouts/manual-draft`), with explicit source labeling.
- Interactive Workout Builder (`/trainer/builder`) supporting day tabs, editable sets/reps/RPE/rest, adding/removing compatible verified exercises, version history comparison, and `approve` / `revise` / `reject` decisions.
- Read-only catalogue view (`/trainer/catalog`) showing live equipment status and verified exercises.
- Individual trainee progress tracking and feedback review (`/trainer/progress`).

---

## 10. Trainee Portal Functionalities

Routes: `/trainee`, `/trainee/progress`

- Displays **only** the trainee's currently `ACTIVE` trainer-approved plan (paused, draft, and rejected versions remain hidden; paused plans show their pause reason).
- Weekly schedule and today's scheduled workout view in `GYM_TIMEZONE` (`Asia/Kolkata` by default).
- Session completion logging (`Completed` / `Missed`) with exercise check-off and structured post-workout feedback (including alternative exercise requests).
- Personal progress charts and session history (`/trainee/progress`).
- Training profile editor (constraint edits pause the active plan for trainer review) and password change dialog.

---

## 11. AI/ML Recommendation System

The recommendation engine in `aiml_service/` is a deterministic Python FastAPI service (not a generative LLM) implementing:

- **Hard Safety Filters:** Enforces restriction confirmation (`ABSTENTION` if unconfirmed), required equipment subset matching, and contraindication exclusion (`NO_SUITABLE_EXERCISES` if zero remain).
- **Explainable Ranking:** Scores surviving exercises across goal match, difficulty alignment, and novelty (`score_components`). For difficulty gaps above the trainee's level, the standalone engine attaches a `DIFFICULTY_ABOVE_LEVEL` warning flag; strict experience-level filtering is enforced by the FastAPI backend.
- **Draft Assembly:** Splits ranked exercises across `days_per_week` (`1..7`) and adapts sets, reps, intensity, and rest intervals to goal and adherence rate (`< 0.5` lowers sets/intensity with an adjustment suggestion).
- **Standalone Seed Data:** `aiml_service/data/exercises.json` holds 32 exercises for standalone execution/unit tests when no runtime catalog is supplied.

---

## 12. Frontend, Backend, and AI/ML Integration

- **Frontend → Backend:** `frontend/src/lib/apiClient.ts` sends JSON requests with `credentials: "include"`, `cache: "no-store"`, and `X-CoachPlan: 1`. On `401`, it attempts one cookie refresh via `/api/auth/refresh` before retrying. In production behind a single origin, `NEXT_PUBLIC_API_URL=/` and `API_INTERNAL_URL` enable Next.js `/api/:path*` rewrites.
- **Backend → AI/ML:** `backend/app/services/ml_service.py` supports `ML_MODE=api` (with `ML_ADAPTER=aiml_service` or `contract`), `module`, `rule_based`, `mock` (dev/test only), and `disabled`, plus optional `ML_FALLBACK_TO_RULES`. No PII (`name`, `email`, `gender`, `password`) and no database session are sent to the AI/ML service.
- **Backend Contract Mapping:** Converts backend single `goals` string into a 1-element list, wraps eligible DB exercises as `catalog`, maps AI/ML `intensity` (`low`/`moderate`/`high`) to RPE (`6.5`/`7.5`/`8.5`), converts integer `reps` to string, rotates ranked selections if a small eligible pool leaves trailing days empty, and validates outputs through `workouts.validate()` before saving or approving.

---

## 13. Supabase PostgreSQL Database Integration

- Uses Supabase PostgreSQL with SQLAlchemy 2.0 and `psycopg 3` (`prepare_threshold=None`, `pool_size=5`, `max_overflow=3`, `pool_pre_ping=True`).
- All application tables live in a dedicated **`coachplan`** schema (13 relational tables plus `coachplan.alembic_version`), kept outside Supabase's exposed Data API schemas.
- Linear Alembic migration chain: `c78cc4eaeb32` (initial) → `b8c3d592a1e4` (username accounts) → `da6f521906ab` (roster index) → `f31ac48e2b07` (login IDs and first-password checks).
- Production requires PostgreSQL TLS (`sslmode=require`, `verify-ca`, or `verify-full`).
- **Active Database State:** The existing Mumbai Supabase PostgreSQL project holds the active development/pre-release schema (`da6f521906ab`), 20 verified exercises, and 8 equipment types; the active admin account has been verified with `development_only=False`. Never reset or reseed the active database.

---

## 14. Runtime Exercise Catalogue Integration

The backend database (`EX-001`–`EX-020` and admin-added records) and standalone `aiml_service/data/exercises.json` (`EX001`–`EX032`) are separate datasets. For example, `EX-001` in Supabase is **Dumbbell Romanian Deadlift** (`lower_back_injury`), whereas `EX001` in the static JSON is **Dumbbell Bench Press** (`shoulder_injury`, `wrist_injury`).

- Never strip hyphens or assume numeric ID equivalence.
- With the runtime catalog compatibility update (`aiml_service/app.py` and `aiml_service/schemas.py`), the backend passes eligible verified DB exercises through the optional `catalog` field:
  - `catalog` omitted → standalone 32-exercise seed behavior preserved.
  - `catalog: [...]` supplied → engine ranks only those verified runtime exercises using real DB codes.
  - `catalog: []` supplied → engine returns `NO_SUITABLE_EXERCISES` instead of falling back to `exercises.json`.
- **Integration Status:** On `origin/main` (`be8687c`), the committed `aiml_service/` does **not** yet include the optional `catalog` compatibility patch; those two changes are maintained separately as Samson A's compatibility contribution (`feature/coachplan-aiml-compatibility`) and must be merged and re-tested before production cutover.

---

## 15. Equipment and Injury Safety Constraints

- **8 locked canonical equipment types** (synchronized across frontend, backend, and `aiml_service/schemas.py`): `bodyweight`, `dumbbell`, `barbell`, `bench`, `cable_machine`, `leg_press_machine`, `kettlebell`, `resistance_band`.
- **5 canonical injury restriction tags:** `knee_injury`, `shoulder_injury`, `lower_back_injury`, `elbow_injury`, `wrist_injury`.
- **Experience levels:** `beginner`, `intermediate`, `advanced`.
- **Goals:** `hypertrophy`, `strength`, `endurance`.
- **Days per week:** integer `1..7`.
- **Fail-closed safety:** Unconfirmed restriction screening blocks plan generation; missing/invalid exercise safety metadata excludes the exercise; multi-equipment exercises require every listed item to be selected and currently `Available`. Software rules assist trainer workflow checks and do not replace medical clearance.

---

## 16. Individual Trainee Progress Tracking

- **Trainee view (`/trainee/progress`):** All-time, weekly, and monthly adherence summaries, streak, six-week chart points, and completed/missed session history.
- **Trainer view (`/trainer/progress`):** Scoped to assigned trainees only, featuring a roster overview with sorting and comparisons, individual trainee detail drill-down, date-range filters, search, paginated session history (`GET /api/trainer/trainees/{code}/progress`), charts, and timezone-aware calendar totals (`backend/app/services/trainer_progress.py` and `frontend/src/app/trainer/progress/Overview.tsx`).

---

## 17. Alternative Workout Request Workflow

1. During session logging in `/trainee`, a trainee submits structured feedback (`difficulty_rating`, `joint_discomfort`, `note_category`, and `request_alternative: true`).
2. The request is persisted in `coachplan.workout_logs` and surfaces in the assigned trainer's dashboard and `/trainer/progress` view (including pending review indicators).
3. The trainer inspects the request and acknowledges it via `POST /api/trainer/feedback/{log_id}/review`, which records `trainer_reviewed = true` and audits the review.
4. If program changes are needed, the trainer creates or revises a draft in `/trainer/builder` and explicitly approves a new plan version.

---

## 18. Installation and Prerequisites

- **OS:** Windows PowerShell 5.1+ (for the root launcher scripts; individual services run cross-platform)
- **Node.js & npm:** Node.js 20+ (verified locally on `v25.0.0`)
- **Python:** Python 3.13+ (Docker uses `python:3.13-slim`; verified locally on `3.14.0`)
- **PostgreSQL:** Supabase PostgreSQL project (or local PostgreSQL 17+ for isolated development/testing)

Install dependencies:

```powershell
# Backend virtual environment (also used to run aiml_service via start-coachplan.ps1)
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
cd ..

# Frontend packages
cd frontend
npm ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
cd ..
```

Populate `backend/.env` and `frontend/.env.local` privately before starting. For local work, target an isolated PostgreSQL database. Run `alembic upgrade head` in `backend/` and seed only a fresh development database. Phase 4 requires `f31ac48e2b07`. The [migration guide](docs/DATABASE.md#4-alembic-migration-workflow) covers an approved upgrade of existing accounts. Keep the active database unchanged during manual review.

---

## 19. Environment Variable Configuration (Placeholders Only)

Never commit `.env`, `.env.local`, passwords, database URLs, JWT keys, or API keys.

### Backend (`backend/.env` locally / host secrets in production)

| Variable | Local Development Example | Production Requirement |
| --- | --- | --- |
| `APP_NAME` | `CoachPlan` | `CoachPlan` |
| `APP_ENV` | `development` | `production` |
| `SEED_ADMIN_USERNAME` | `<DEV_SEED_USERNAME>` | Leave empty / unset |
| `SEED_ADMIN_PASSWORD` | `<DEV_SEED_PASSWORD>` | Leave empty / unset |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@HOST:5432/postgres?sslmode=require` | Mumbai Supabase URI with `sslmode=require` / `verify-full` (unquoted in host env) |
| `JWT_SECRET_KEY` | `<RANDOM_SECRET_MIN_32_CHARS>` | Separate random secret (`32+` chars) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | `30` (positive integer) |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` | `7` (positive integer) |
| `FRONTEND_URL` | `http://localhost:3000` | `<PROD_FRONTEND_HTTPS_ORIGIN>` (no trailing slash) |
| `ML_MODE` | `api` | `api` (never `mock`) |
| `ML_ADAPTER` | `aiml_service` | `aiml_service` (after compatibility PR merges) |
| `ML_SERVICE_URL` | `http://localhost:8001/recommend` | `<PROD_AIML_HTTPS_RECOMMEND_URL>` |
| `ML_MODULE` | `ml:recommend` | Unused in `api` mode |
| `ML_FALLBACK_TO_RULES` | `false` | `false` (unless fallback explicitly approved) |
| `GYM_TIMEZONE` | `Asia/Kolkata` | `Asia/Kolkata` |

### Frontend (`frontend/.env.local` locally / host env in production)

| Variable | Local Development Example | Production Requirement |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | `/` (same-origin proxy) or `<PROD_BACKEND_HTTPS_ORIGIN>` |
| `API_INTERNAL_URL` | *(unset locally)* | `<PROD_BACKEND_HTTPS_ORIGIN>` (no trailing path; enables `/api/:path*` rewrite) |

---

## 20. Development Startup Instructions

First check that `DATABASE_URL` targets your migrated development database. The launcher inherits environment variables and otherwise uses the project environment files. Never use live data for the manual test checklist.

From the repository root (`Equipment-Aware-Workout-Builder`):

```powershell
.\start-coachplan.ps1
```

Optional flag to suppress auto-opening the browser:

```powershell
.\start-coachplan.ps1 -NoBrowser
```

Stop all tracked services cleanly before switching modes:

```powershell
.\stop-coachplan.ps1
```

Local endpoints:
- **Frontend:** `http://localhost:3000` (entry: `http://localhost:3000/login`)
- **Backend API:** `http://localhost:8000` (health: `/api/health`, docs: `/docs`)
- **AI/ML Service:** `http://localhost:8001` (started automatically when `ML_MODE=api` and `ML_ADAPTER=aiml_service`; health: `/health`, docs: `/docs`)

`start-coachplan.ps1` validates ports on both `127.0.0.1` and `::1`, prevents duplicate tracked processes, records ownership timestamps/executables in `.coachplan-pids.json`, and writes service logs to `.coachplan-logs/`. It does **not** reset, reseed, or migrate the database.

---

## 21. Optimized Production Frontend Startup Instructions

Stop any running development stack first, then launch with the verified Next.js production build (`next start`):

```powershell
.\stop-coachplan.ps1
.\start-coachplan.ps1 -Mode Production
```

The launcher hashes frontend inputs and `.next` build outputs (stored in `.coachplan-logs/production-build.json`), rebuilds only when inputs/outputs change, and serves the compiled app with **zero Fast Refresh / HMR events**.

> **Important:** `-Mode Production` only switches the **Next.js frontend** to `next start`. It does **not** automatically set `APP_ENV=production` or change FastAPI settings in `backend/.env`. Full backend production mode requires separate production environment variables (empty `SEED_ADMIN_*`, HTTPS `FRONTEND_URL`/`ML_SERVICE_URL`, PostgreSQL TLS, and a dedicated `JWT_SECRET_KEY`).

---

## 22. Testing and Verification Results

Phase 4 automated checks passed locally on 26 December 2026: TypeScript (`0`), ESLint (`0`), Next.js production build (`19/19` static pages including `/change-password`), `34` backend `pytest` tests (`1` Starlette warning), `23` AI/ML unit tests, Alembic `f31ac48e2b07` upgrade/collision-skip/downgrade-guard/rollback/re-upgrade/`alembic check` rehearsal, live FastAPI-to-AI/ML round-trip (`success` & `abstained`), and responsive Edge browser checks (`9/9` auth/redirect/password-change checks, `0` horizontal overflows, `0` console errors/warnings/page errors). Personal manual verification of all 18 review checklist items was completed by Kalyanakumar M. See [testing](docs/TESTING.md) for full details.

### Earlier verification before unified login

These results describe the previous build on 26 December 2026.

| Check | Result |
| --- | --- |
| TypeScript (`cd frontend; npx tsc --noEmit`) | Passed (exit `0`) |
| ESLint (`cd frontend; npm run lint`) | Passed (exit `0`) |
| Next.js production build (`cd frontend; npm run build`) | Passed (exit `0`, `4.3s` compile, `3.4s` TS, `18/18` static pages) |
| Backend tests (`cd backend; pytest -q` on isolated `coachplan_test`) | `28 passed, 1 warning` (Starlette `httpx` deprecation warning) |
| Alembic migrations (`upgrade head` + `check`, isolated DB) | Passed (`No new upgrade operations detected.`) |
| AI/ML unit tests (`cd aiml_service; python -m unittest discover -s tests -v`) | `23` tests `OK` (`0.110s`, 1 Starlette deprecation warning) |
| Runtime catalogue & backend adapter integration (with Samson's patch applied) | Passed (omitted seed fallback, runtime IDs, empty-catalog `NO_SUITABLE_EXERCISES`, equipment filtering, `EX-001` lower-back exclusion, `DIFFICULTY_ABOVE_LEVEL` warning behavior, live FastAPI adapter `success` & `abstained`) |
| Production config & lifespan validation (isolated DB) | Passed (all 7 invalid config cases rejected; `development_only` blocked before rotation and allowed after `/api/auth/change-password`) |
| Browser console & Fast Refresh (`next start`) | `0` console errors, `0` warnings, `0` page errors across 14 routes; trainer edit modal debounce-reset regression fixed (`BUG_REPRODUCED: false`); `0` HMR WebSockets and `0` idle requests in production frontend mode |
| Secret & whitespace scans | `0` secret/credential pattern hits; `git diff --check` exit `0` |

Note: No automated unit/E2E test runner script (`jest`/`vitest`/`playwright`) is configured in `frontend/package.json`. Browser checks were run separately during verification.

---

## 23. Current Deployment Status

- **Database:** Active Mumbai Supabase PostgreSQL project remains at migration `da6f521906ab` (`20` verified exercises, `8` equipment types, active admin account has `development_only=False`). **Pending release requirement:** applying migration `f31ac48e2b07` to active Supabase requires separate explicit approval.
- **AI/ML Compatibility:** Runtime exercise catalogue support (`aiml_service/app.py`, `aiml_service/schemas.py`) is already merged into `main` via PR #8 (`ab84a27`).
- **Hosted Application Deployment:** **Not yet deployed.** Production hosting URLs and separate production environment secrets for the Next.js frontend, FastAPI backend, and AI/ML service have not yet been assigned.
- **Release Gate:** Merging Phase 4 requires mentor review; cutover requires separate approval to migrate active Supabase to `f31ac48e2b07` and configuring separate production HTTPS environment variables.

---

## 24. Team Members and Contributions

**Kalyanakumar M — Full Stack Development**
- Frontend development (Next.js App Router portals for Admin, Trainer, and Trainee).
- Backend development (FastAPI REST API, authentication/RBAC, workout validation, progress services).
- Database integration (Supabase PostgreSQL, SQLAlchemy ORM, Alembic migrations).
- UI/UX refinement (Digital Training Notebook aesthetic, responsive layouts, modal stability).
- Full-stack integration (AI/ML HTTP adapter, startup/shutdown scripts).
- Testing and deployment preparation (backend/API tests, production validators, documentation).

**Samson A — AI/ML Development**
- AI/ML recommendation system (`aiml_service/` FastAPI service).
- Exercise recommendation engine (explainable ranker and workout assembler).
- Equipment and injury safety logic (hard filters, abstention handling, seed dataset, unit tests).
- AI/ML integration collaboration (runtime catalogue compatibility handover).

**Ahill S — Mentor**
- Architecture review, technical guidance, and simulation feedback.

---

## 25. Additional Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Database Documentation](docs/DATABASE.md)
- [Setup & Installation Guide](docs/SETUP_GUIDE.md)
- [User Guide](docs/USER_GUIDE.md)
- [Performance Report](docs/PERFORMANCE.md)
- [Testing Guide](docs/TESTING.md)
- [AI/ML Integration Guide](docs/AI_INTEGRATION.md)
- [AI Usage Record](AI_USAGE.md)
