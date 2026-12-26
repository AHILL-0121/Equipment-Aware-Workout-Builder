# CoachPlan Architecture

This document describes the actual architecture implemented across `frontend/` and `backend/` in **CoachPlan – Equipment-Aware Workout Builder** (PS-16).

---

## 1. Full-Stack System Architecture

```mermaid
flowchart LR
    Browser["Browser Client<br/>(Admin / Trainer / Trainee)"]
    Frontend["Next.js 16 App Router (frontend/)<br/>React 19 · TanStack Query · Zod · Motion · Recharts"]
    Proxy["Next.js /api/:path* Rewrite<br/>(Optional in prod via API_INTERNAL_URL)"]
    API["FastAPI Backend (backend/app/main.py)<br/>CORS · X-CoachPlan CSRF · RBAC · 50 Endpoints"]
    Gen["Workout Generation Pipeline<br/>workout_generator.py + ml_service.py"]
    DB[("PostgreSQL (Supabase-compatible)<br/>Schema: coachplan (13 Tables + alembic_version)")]
    ML["External AI/ML Service / Module<br/>(Samson A's ml:recommend or HTTPS endpoint)"]

    Browser -->|"HTTPS + HttpOnly Cookies"| Frontend
    Frontend -->|"Direct (local) or same-origin /api/*"| Proxy
    Proxy -->|"JSON + X-CoachPlan: 1 + Cookies"| API
    API <-->|"SQLAlchemy 2.0 + psycopg 3"| DB
    API -->|"Constraints + Live DB Pool"| Gen
    Gen -->|"7-field PII-free Constraints"| ML
```

### Layer Responsibilities
- **Frontend (`frontend/`):** Next.js App Router with strict TypeScript (`strict: true`), Tailwind CSS 4 (`@tailwindcss/turbopack`), TanStack Query in-memory cache (`staleTime: 30s` default, `60s` for `exerciseOptions`), React Hook Form + Zod validation matching backend enums verbatim, Motion animations (`<MotionConfig reducedMotion="user">`), Recharts charts (loaded lazily via `DeferredCharts`), and role-isolated layouts inside `AppShell.tsx`.
- **Backend (`backend/`):** FastAPI (`app.main:app`) mounting 6 routers under `/api`: `auth`, `accounts`, `catalogue`, `workouts`, `trainee`, and `dashboard`. Every mutating request (`POST`, `PATCH`, `DELETE`) passes through `browser_policy` middleware enforcing `X-CoachPlan: 1` and exact `Origin` matching.
- **Database (`coachplan` schema):** PostgreSQL via SQLAlchemy 2.0 + `psycopg 3`, `pool_size=5`, `max_overflow=3`, `pool_pre_ping=True`, `prepare_threshold=None`, `hide_parameters=True`. TLS `sslmode` is enforced when `APP_ENV=production`.
- **External AI/ML Boundary:** `app/services/ml_service.py` isolates Samson A's external ML implementation so no PII (`name`, `email`, `gender`, `password`) and no DB session ever cross into the ML module or API.

---

## 2. Authentication & JWT Lifecycle

CoachPlan uses **cookie-based JWT authentication** backed by database-persisted refresh sessions (`coachplan.refresh_sessions`). Tokens are never stored in `localStorage` or `sessionStorage`.

```mermaid
sequenceDiagram
    participant U as Browser / apiClient.ts
    participant A as FastAPI (/api/auth/*)
    participant D as PostgreSQL (coachplan)

    U->>A: POST /api/auth/login (username or ID, password) + X-CoachPlan: 1
    A->>D: Match normalized username OR uppercase user_code, lock row
    A->>A: Verify Argon2id hash (dummy hash if missing user)
    A->>D: INSERT refresh_sessions (id=sid, token_hash=SHA-256)
    A-->>U: 200 OK + Set-Cookie: access (30m, /api), refresh (7d, /api/auth)

    alt must_change_password
        U->>A: POST /api/auth/change-password with current, new and confirmation
        A->>D: Verify current, store new hash, clear flag and revoke sessions
        A-->>U: Fresh cookies and identity
    end
    U->>A: GET /api/trainer/dashboard (trainer example)
    alt Access cookie expired (401)
        U->>A: POST /api/auth/refresh (refresh cookie) + X-CoachPlan: 1
        A->>D: Lock user + unrevoked unexpired refresh_sessions row
        A->>D: Revoke old session row + INSERT rotated session row
        A-->>U: 200 OK + New access & refresh cookies
        U->>A: Retry original GET /api/trainer/dashboard once
    end

    U->>A: POST /api/auth/logout + X-CoachPlan: 1
    A->>D: Mark refresh_sessions.revoked_at = now()
    A-->>U: 200 OK + Clear access & refresh cookies
```

The [sign-in flowchart](PHASE4_AUTH.md) shows the complete routing decision. A rejected login returns a generic error. The role comes from PostgreSQL. A prefix or client route never grants permission.

`SessionUser` validates the cookie and its live session row. Identity and password rotation can use this restricted identity. The shared `Actor` dependency additionally rejects a pending password change before any business handler. Role-specific dependencies build on `Actor`. The frontend suppresses dashboard queries while restricted. Refresh re-reads the current account, so it cannot remove the restriction.

### Key Security Controls
- **Passwords:** Hashed with `argon2-cffi` (`PasswordHasher`). Both username and sign-in ID matching are case-insensitive while passwords preserve exact characters and whitespace.
- **Session Restoration:** `POST /api/auth/session` checks the `access` cookie first and only rotates the `refresh` cookie if `access` is missing/expired; returns `null` when signed out.
- **Immediate Revocation:** Password changes, admin password resets, account deactivation, and deletion call `revoke_all(db, user.id)` to invalidate every active refresh session immediately.
- **JWT Claims:** HS256 signed with `JWT_SECRET_KEY` (minimum 32 chars), `iss: "coachplan"`, required claims `["exp", "sub", "sid", "kind"]`. `HttpOnly` + `SameSite=Lax` always; `Secure` when `APP_ENV=production`.
- **CSRF Guard:** All `POST`/`PATCH`/`DELETE` requests require `X-CoachPlan: 1` and an `Origin` matching `FRONTEND_URL` (or the backend origin outside production for Swagger UI).

---

## 3. Role-Based Access Control (RBAC)

Both frontend route guards (`AppShell.tsx`) and backend dependencies (`app/core/dependencies.py`) enforce strict role separation:

| Role | Backend Dependency | Allowed Portals | Data Scope |
| --- | --- | --- | --- |
| **`admin`** | `Admin` | `/admin`, `/admin/users`, `/admin/equipment`, `/admin/exercises` | All non-archived users, assignments, equipment inventory, exercise catalogue, global audit logs. Cannot log workouts as trainee. |
| **`trainer`** | `Coach` | `/trainer`, `/trainer/builder`, `/trainer/catalog`, `/trainer/progress` | Only trainees where `assigned_trainer_id` matches the trainer (`404` for out-of-scope IDs). Read-only equipment/catalogue views. |
| **`trainee`** | `Member` | `/trainee`, `/trainee/progress` | Strictly own profile, own **active approved** workout plan (never drafts), own session logs, feedback, and progress. |

---

## 4. Workout Generation, Validation & Approval Pipeline

```mermaid
flowchart TD
    Start["Trainer updates Trainee Preferences<br/>(PATCH /api/trainer/trainees/{code})"]
    Check{"restriction_data_confirmed<br/>== true?"}
    Block["409 / Abstention Banner<br/>Draft generation blocked"]
    Pool["build_eligible_pool(db, constraints)<br/>• Normalize equipment aliases<br/>• Verify Exercise.is_verified == true<br/>• Fail-closed on missing/invalid contraindications<br/>• Exclude above experience_level<br/>• Exclude restriction conflicts<br/>• Require ALL multi-equipment items selected & operational"]
    Empty{"Eligible pool<br/>empty?"}
    OOS{"Selected gear<br/>out of service?"}
    Err409["HTTP 409<br/>Friendly out-of-service message"]
    Abstain["HTTP 200 Abstention<br/>missing_information returned"]
    Mode{"ML_MODE"}
    ML["External ML Adapter<br/>(module / api: 7-field Constraints)"]
    Rule["RuleBasedGenerator<br/>(muscle buckets, goals/level matrix,<br/>split rotation, safety_flags, exclusions)"]
    Fallback{"ML error &<br/>ML_FALLBACK_TO_RULES?"}
    Err503["HTTP 503<br/>Service unavailable"]
    Lock["Acquire pg_advisory_xact_lock(160061)<br/>Re-check plan head, actor active, updated_at"]
    Val["workouts.validate(db, trainee, days)<br/>Final DB safety check"]
    Draft["Save DRAFT Version (vN)<br/>Tagged with source:<br/>ML / RULE-BASED / DEV MOCK / ML Fallback"]
    Review["Trainer Review on /trainer/builder<br/>(Edit, Add/Remove, Save, Reject, Revise, Approve)"]
    Active["Status -> ACTIVE<br/>Prior ACTIVE -> RETIRED<br/>Visible in Trainee Portal"]

    Start --> Check
    Check -- "false" --> Block
    Check -- "true" --> Pool
    Pool --> Empty
    Empty -- "yes" --> OOS
    OOS -- "yes" --> Err409
    OOS -- "no" --> Abstain
    Empty -- "no" --> Mode
    Mode -- "module / api" --> ML
    Mode -- "rule_based / mock" --> Rule
    ML -- "failure" --> Fallback
    Fallback -- "true" --> Rule
    Fallback -- "false" --> Err503
    ML -- "success" --> Lock
    Rule -- "success" --> Lock
    Lock --> Val
    Val --> Draft
    Draft --> Review
    Review -- "Approve" --> Active
```

### Automatic Plan Pause Triggers
Any of the following automatically transitions a trainee's `ACTIVE` plan version to `PAUSED` (immediately hiding it from the Trainee Portal until a trainer reviews and approves a new version):
1. Equipment used in the plan is marked `Out of Service` (`units_operational = 0` or `DELETE /api/equipment/{id}`).
2. An exercise used in the plan is edited or withdrawn (`is_verified = false`).
3. Trainee training constraints (`experience_level`, `goals`, `restrictions`, `available_equipment`, `days_per_week`, `restriction_data_confirmed`) change.
4. Trainee account is deactivated (`is_active = false`).

---

## 5. Workout Version State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT: generate / manual-draft
    DRAFT --> SUPERSEDED: new draft or draft edit
    DRAFT --> REJECTED: trainer rejects (reason required)
    DRAFT --> REVISION_REQUESTED: trainer requests revision
    REVISION_REQUESTED --> DRAFT: clones prescriptions into vN+1
    DRAFT --> ACTIVE: trainer approves (re-validated)
    ACTIVE --> PAUSED: equipment outage / exercise edit / constraint change / deactivation
    ACTIVE --> REVISION_REQUESTED: trainer requests revision
    ACTIVE --> RETIRED: newer version approved
```

PostgreSQL partial unique indexes guarantee at most **one** open `DRAFT` and **one** current (`ACTIVE` or `PAUSED`) version per `plan_id`.

---

## 6. Frontend Architecture (`frontend/src/`)

- **Providers:** `CoachPlanProvider.tsx` wraps the app in TanStack Query (`QueryClientProvider`) and exposes session, role-scoped dashboard state, dirty draft tracking, and mutation helpers.
- **Route Isolation:** `AppShell.tsx` keeps the forest-green sidebar mounted across in-portal navigation, verifies the authenticated role matches the portal route prefix (`/admin`, `/trainer`, `/trainee`), and redirects mismatched users cleanly.
- **Shared Logic:**
  - `src/lib/schemas.ts` — canonical Zod enums matching backend Pydantic models verbatim.
  - `src/lib/apiClient.ts` — cookie-authenticated `fetch` wrapper with `X-CoachPlan: 1`, 25s timeout, and single-flight refresh retry on `401`.
  - `src/lib/eligibility.ts` — shared equipment normalization, compatible exercise filtering, and draft source badge formatting.
  - `src/lib/media.ts` — `getProfileImage(role, gender)` mapping role & gender to shared images in `public/images/`.
  - `src/lib/adminQueries.ts` — shared TanStack Query options (`rosterOptions`, `exerciseOptions` with `staleTime: 60s`).
- The Digital Training Notebook uses forest green `#183D2D`, warm paper `#F6F4ED`, sage `#E9EBDD`, Bricolage Grotesque and DM Sans. The two authentication screens share the existing planning desk SVG.
