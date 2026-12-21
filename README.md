# CoachPlan – Equipment-Aware Workout Builder

> **Problem Statement:** PS-16 · Builstry Services Technical Simulation, Batch 01 (14–27 December 2026)  
> **Repository:** `AHILL-0121/Equipment-Aware-Workout-Builder`

## Team and Roles

| Team Member | Role | Scope |
| --- | --- | --- |
| **Kalyanakumar M** | Full-Stack Developer (FSD) | Next.js frontend, FastAPI REST API, PostgreSQL schema & Alembic migrations, auth/RBAC, ML adapter & rule-based fallback, documentation |
| **Samson A** | AI/ML Developer | External workout recommendation engine (`ai/` / `ml:recommend` or HTTPS API) |
| **Ahill S** | Mentor | Architecture review, technical guidance, and simulation feedback |

---

## 1. Project Overview

**CoachPlan** is a role-isolated, equipment-aware personal training workout builder and gym operations platform. It connects a **Next.js (App Router)** frontend, a **FastAPI** backend, and a **PostgreSQL** (`coachplan` schema, compatible with Supabase) database behind an adapter boundary for external AI/ML recommendations.

### Problem Statement
Generic workout programs often prescribe exercises without accounting for available gym equipment, live station outages, trainee experience level, or injury restrictions. Conversely, automated suggestions published directly without coach oversight risk assigning unsafe movements to members.

### Proposed Solution
CoachPlan enforces structured safety gates across the entire workflow:
1. **Strict Enum Constraints:** Trainee profiles use validated dropdown/multi-select enums—no free text—for `experience_level`, `goals`, `restrictions`, `available_equipment`, `days_per_week`, and `restriction_data_confirmed`.
2. **Equipment & Injury Filtering:** The backend normalizes equipment names, requires all equipment for multi-equipment exercises to be both selected and operational in the database, and uses fail-closed injury restriction filtering (exercises with missing/invalid safety metadata are excluded rather than treated as safe).
3. **Modular Generator Boundary:** Confirmed constraints route to Samson A's external AI/ML module/API when configured (`ML_MODE=module` or `ML_MODE=api`), or to a temporary deterministic **rule-based generator** (`ML_MODE=rule_based` / `mock` in dev, or optional fallback via `ML_FALLBACK_TO_RULES=true`). Drafts are explicitly tagged with their generation source.
4. **Human-in-the-Loop Trainer Approval:** Trainees see and log only the currently `ACTIVE` trainer-approved version. Drafts, revisions, rejected versions, and paused plans stay hidden from the trainee portal.
5. **Automatic Safety Pauses:** Marking equipment `Out of Service`, changing verified exercise metadata, withdrawing verification, or changing trainee constraints automatically pauses affected `ACTIVE` plans until a trainer reviews and approves a new version.

### Project Objectives
- Prevent incompatible or contraindicated exercise prescriptions via Zod + Pydantic v2 validation and server-side catalogue/inventory verification.
- Provide strict role-isolated portals for **Gym Admin**, **Trainer**, and **Trainee** accounts.
- Preserve immutable plan versions, trainer review decisions, and audit logs.
- Support timezone-aware scheduling, daily session logging, structured feedback, and adherence charts.

---

## 2. Features: Implemented vs. Planned

### Implemented
- **Authentication & RBAC:** Dedicated logins (`/login`, `/login/admin`, `/login/trainer`, `/login/trainee`), Argon2id password hashing, HS256 JWT `HttpOnly` cookies, rotating SHA-256 hashed refresh sessions, `X-CoachPlan: 1` header + `Origin` CSRF guard, and password change/reset with session revocation.
- **Admin Portal (`/admin`, `/admin/equipment`, `/admin/exercises`, `/admin/users`):** Summary overview, equipment availability toggles (`Available` / `Out of Service`) with automatic pausing of impacted active plans, verified exercise catalogue CRUD, searchable/paged account roster, trainer/trainee account creation, activation/deactivation, archival, password resets, and trainer assignment.
- **Trainer Portal (`/trainer`, `/trainer/builder`, `/trainer/catalog`, `/trainer/progress`):** Assigned trainee roster, search and pending-draft filter, constraint intake form with live compatible exercise counter, gym-themed loading overlay, draft generation (`POST /api/workouts/generate`) and manual drafting (`POST /api/workouts/manual-draft`), Workout Builder (day tabs, editable sets/reps/RPE/rest, add/remove compatible exercises, generation source badge, version history comparison, approve/revise/reject), and adherence/feedback review.
- **Trainee Portal (`/trainee`, `/trainee/progress`):** Active approved plan only, weekly schedule and today's workout, exercise check-off, `Completed`/`Missed` logging, structured post-workout feedback, personal adherence charts, profile editor, and password change.
- **Database & Migrations:** 13 SQLAlchemy ORM models in the isolated `coachplan` PostgreSQL schema plus linear Alembic migrations (`c78cc4eaeb32` → `b8c3d592a1e4` → `da6f521906ab`).
- **Rule-Based Generator & ML Adapter:** Modular `WorkoutGenerator` interface (`backend/app/services/workout_generator.py` and `backend/app/services/ml_service.py`) supporting `module`, `api`, `rule_based`, `mock` (dev/test only), and `disabled` modes.

### Planned / Pending Integration
- **External AI/ML Model Integration:** Samson A's trained recommendation engine is maintained in a separate PR/module and is **not yet wired** into `backend/.env` in the full-stack deployment.
- **Automated Frontend Tests:** No Jest, Vitest, or Playwright suite is configured in `frontend/package.json`.
- **Operational Hardening:** Automated cleanup of expired `refresh_sessions`, pagination for large trainer/trainee session histories, edge rate limiting, and monitoring.

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js `16.5.2` (App Router, Turbopack, `cacheComponents`, `partialPrefetching`), React `19.3.1`, TypeScript `^5` (strict), Tailwind CSS `4.3.3`, TanStack Query `^5.108.9`, Motion `^15.0.3`, Recharts `^3.11.3`, React Hook Form `^7.93.0`, Zod `^4.6.7`, Lucide React `^1.93.0` |
| **Backend** | Python `3.13`, FastAPI `0.168.3`, Uvicorn `0.58.0`, Pydantic `2.14.4`, `pydantic-settings` `2.16.4`, SQLAlchemy `2.0.59`, Alembic `1.20.1`, `psycopg[binary]` `3.3.10`, `httpx` `0.29.0`, `tzdata` `2026.6` |
| **Database** | PostgreSQL (Supabase-compatible), dedicated `coachplan` schema (13 ORM tables + `coachplan.alembic_version`) |
| **Auth & Security** | `PyJWT` `2.15.1` (HS256), `argon2-cffi` `25.1.0`, `HttpOnly` + `SameSite=Lax` cookies (`Secure` in production), `X-CoachPlan: 1` + `Origin` checks |
| **Testing & Tooling** | Backend: `pytest` `9.2.0` + `TestClient`, Ruff. Frontend: `tsc --noEmit`, ESLint (`eslint-config-next` `16.5.2`), `next build` |
| **Containerization** | `backend/Dockerfile` (`python:3.13-slim`, non-root `coachplan` user) |

---

## 4. Architecture & Repository Structure

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full Mermaid system, authentication, and workout generation diagrams.

```text
Equipment-Aware-Workout-Builder/
├── frontend/               # Next.js App Router UI (submitted via PR #3)
├── backend/                # FastAPI REST API, SQLAlchemy models, Alembic, tests (PR #4)
├── ai/                     # Teammate's AI/ML recommendation module (separate PR #1)
├── docs/                   # Technical documentation suite
│   ├── ARCHITECTURE.md
│   ├── API_DOCUMENTATION.md
│   ├── DATABASE.md
│   ├── SETUP_GUIDE.md
│   ├── USER_GUIDE.md
│   ├── PERFORMANCE.md
│   ├── TESTING.md
│   └── AI_INTEGRATION.md
├── .github/                # Pull request template
├── .env.example            # Root placeholder template
├── .gitignore
├── AI_USAGE.md             # Shared AI tool usage record
└── README.md
```

---

## 5. Quick Start

Full step-by-step instructions (including Windows PowerShell commands, Supabase setup, and troubleshooting) are in [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md).

### Backend (`backend/`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Populate DATABASE_URL, JWT_SECRET_KEY (32+ chars), FRONTEND_URL, and dev seed vars privately
alembic upgrade head
python -m app.db.seed          # Development only: creates initial admin + 8 equipment + 20 exercises
uvicorn app.main:app --reload --port 8000
```
- **Swagger UI:** `http://localhost:8000/docs`
- **OpenAPI JSON:** `http://localhost:8000/openapi.json`
- **Health Check:** `http://localhost:8000/api/health`

### Frontend (`frontend/`)
```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
# Ensure NEXT_PUBLIC_API_URL=http://localhost:8000 (no trailing /api)
npm run dev
```
- **Role Gateway:** `http://localhost:3000/login`
- **Portal Logins:** `/login/admin`, `/login/trainer`, `/login/trainee`

---

## 6. Documentation Index

- [Architecture Overview](docs/ARCHITECTURE.md) — system, auth/JWT, RBAC, and workout generation diagrams
- [API Documentation](docs/API_DOCUMENTATION.md) — all 50 FastAPI REST endpoints
- [Database Documentation](docs/DATABASE.md) — 13 ORM tables, ER diagram, constraints, and Alembic migrations
- [Setup & Installation Guide](docs/SETUP_GUIDE.md) — prerequisites, PowerShell/Unix steps, Supabase, troubleshooting
- [User Guide](docs/USER_GUIDE.md) — Admin, Trainer, and Trainee portal workflows
- [Performance Report](docs/PERFORMANCE.md) — measured timings, query counts, and optimizations
- [Testing Guide](docs/TESTING.md) — backend, frontend, matrix, and manual checks (passed vs. pending/blocked)
- [AI/ML Integration Guide](docs/AI_INTEGRATION.md) — 7-field `Constraints` contract, `ML_MODE`, fallback, and approval gate
- [AI Usage Record](AI_USAGE.md) — factual AI assistance log across contributors

---

## 7. Environment Variables (Placeholders Only)

Never commit `.env`, `.env.local`, database passwords, JWT secrets, or API keys.

- **Backend (`backend/.env.example`):** `APP_NAME`, `APP_ENV`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD`, `DATABASE_URL`, `JWT_SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `FRONTEND_URL`, `ML_MODE` (`module` | `api` | `rule_based` | `mock` | `disabled`), `ML_SERVICE_URL`, `ML_MODULE`, `ML_FALLBACK_TO_RULES`, `GYM_TIMEZONE`.
- **Frontend (`frontend/.env.example`):** `NEXT_PUBLIC_API_URL` (`http://localhost:8000` locally, `/` behind proxy), optional `API_INTERNAL_URL` (HTTPS upstream for Next.js `/api/:path*` rewrite).

---

## 8. Testing & Verification

See [docs/TESTING.md](docs/TESTING.md) for full details and exact commands:
- **Backend:** `python -m pytest -q` (requires `TEST_DATABASE_URL` pointing to a disposable local `coachplan_test` PostgreSQL database); `ruff check app tests`; isolated OpenAPI/auth checks.
- **Frontend:** `npx tsc --noEmit`, `npm run lint`, and `npm run build` inside `frontend/`.

---

## 9. Known Limitations

- External AI/ML recommendation service is not connected by default; use `ML_MODE=rule_based` (or `mock` in dev) until Samson A's module/API is wired in.
- The seeded development catalogue contains **2 verified bodyweight exercises** (`EX-008`, `EX-011`) and **0 standalone `bench` exercises**, so constrained profiles show a *"Limited eligible pool"* notice or abstain cleanly until Admin adds more verified exercises.
- Frontend has no automated unit/E2E test runner configured yet.
- Backend serializes concurrent gym writes with a single PostgreSQL advisory lock (`160061`), and trainer/trainee dashboards return full permitted session histories without pagination.
- Software contraindication tags and approval gates do not replace certified clinical/medical clearance.

---

## 10. Rules & AI Usage Record

See [AI_USAGE.md](AI_USAGE.md). Dummy or synthetic data only. Never commit secrets. Work on branches and open pull requests.
