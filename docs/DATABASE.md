# CoachPlan Database Documentation

This document describes the actual relational schema, ORM implementation, constraints, and Alembic migration workflow implemented in `backend/app/models/__init__.py`, `backend/app/db/`, and `backend/alembic/`.

---

## 1. Engine, Schema & Connection Architecture

- **Database Engine:** PostgreSQL (compatible with Supabase PostgreSQL 15+ and local PostgreSQL for development/testing).
- **ORM:** SQLAlchemy `2.0.59` (`DeclarativeBase` with `MetaData(schema="coachplan")`).
- **Driver:** `psycopg[binary]` `3.3.10` (`session.py` rewrites `postgresql://` URLs to `postgresql+psycopg://`).
- **Connection Pool (`backend/app/db/session.py`):**
  - `pool_pre_ping=True`
  - `pool_size=5`, `max_overflow=3`, `pool_timeout=8`, `pool_use_lifo=True`
  - `hide_parameters=True` (prevents leaking sensitive values in SQLAlchemy logs)
  - `connect_args={"prepare_threshold": None, "connect_timeout": 8}` (safe for pooled Supabase Session Pooler connections)
- **TLS:** Production (`APP_ENV=production`) requires `sslmode` in `("require", "verify-ca", "verify-full")`.
- **Schema Isolation:** All 13 application tables and `alembic_version` reside in the dedicated **`coachplan`** schema so Supabase-managed schemas (`auth`, `public`, `storage`, etc.) are never modified or exposed to PostgREST Data API roles.
- **Concurrency Lock:** Write transactions affecting plan generation, approval, seeding, or initial admin bootstrap acquire `pg_advisory_xact_lock(160061)`. Alembic migration runs acquire `pg_advisory_xact_lock(160060)`.

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o| trainer_profiles : "has optional"
    users ||--o| trainee_profiles : "has optional"
    users ||--o{ refresh_sessions : "owns"
    users ||--o{ audit_logs : "records"
    users ||--o{ equipment : "updated_by"
    users ||--o{ plan_reviews : "reviews"
    users ||--o{ workout_plan_versions : "approved_by"

    trainer_profiles ||--o{ trainee_profiles : "assigned_trainer"
    trainer_profiles ||--o{ workout_plans : "owns"

    trainee_profiles ||--o| workout_plans : "has one"
    trainee_profiles ||--o{ workout_logs : "logs"

    exercises ||--o{ exercise_equipment : "requires"
    equipment ||--o{ exercise_equipment : "used_by"
    exercises ||--o{ workout_plan_items : "referenced_by"

    workout_plans ||--o{ workout_plan_versions : "contains"
    workout_plan_versions ||--o{ workout_plan_items : "contains"
    workout_plan_versions ||--o{ plan_reviews : "reviewed_by"
    workout_plan_versions ||--o{ workout_logs : "logged_against"

    users {
        uuid id PK
        text code UK
        text name
        text username "unique lower()"
        text user_code UK "generated login ID"
        boolean must_change_password "temporary credential gate"
        text email UK "nullable, lowercase"
        timestamptz deleted_at "nullable"
        boolean development_only
        text password_hash
        text role "admin|trainer|trainee"
        text gender "nullable"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    trainer_profiles {
        uuid id PK
        uuid user_id FK,UK
        text trainer_id UK
        text specialization
        text qualification
        text facility
    }
    trainee_profiles {
        uuid id PK
        uuid user_id FK,UK
        text trainee_id UK
        uuid assigned_trainer_id FK "nullable"
        text experience_level
        text goals
        jsonb restrictions
        boolean restriction_data_confirmed
        jsonb available_equipment
        integer days_per_week "1..7"
        timestamptz updated_at
    }
    equipment {
        uuid id PK
        text name UK
        text category
        boolean is_available
        integer units_total
        integer units_operational
        text zone
        text maintenance_note
        timestamptz updated_at
        uuid updated_by FK
    }
    exercises {
        uuid id PK
        text code UK
        text name UK
        text muscle_group
        text experience_level
        jsonb contraindications
        boolean is_verified
        text source_note
        jsonb details
    }
    exercise_equipment {
        uuid exercise_id PK,FK
        uuid equipment_id PK,FK
    }
    workout_plans {
        uuid id PK
        uuid trainee_id FK,UK
        uuid trainer_id FK
        uuid active_version_id FK "nullable composite"
        timestamptz created_at
    }
    workout_plan_versions {
        uuid id PK
        uuid plan_id FK
        integer version_number
        text status
        text rationale
        text source
        jsonb safety_flags
        jsonb exclusions
        jsonb days
        timestamptz created_at
        timestamptz approved_at "nullable"
        uuid approved_by FK "nullable"
        timestamptz ended_at "nullable"
        text pause_reason "nullable"
        text revision_reason "nullable"
    }
    workout_plan_items {
        uuid id PK
        uuid plan_version_id FK
        integer day_number "1..7"
        integer position
        uuid exercise_id FK
        jsonb snapshot
        integer sets
        text reps
        double intensity_rpe "1..10"
        integer rest_seconds
    }
    plan_reviews {
        uuid id PK
        uuid version_id FK
        uuid reviewer_id FK
        text decision
        text reason "nullable"
        timestamptz reviewed_at
    }
    workout_logs {
        uuid id PK
        uuid trainee_id FK
        uuid plan_version_id FK
        text session_key UK
        date scheduled_date
        integer day_number
        text completion_status "Completed|Missed"
        jsonb feedback "nullable"
        boolean trainer_reviewed
        timestamptz logged_at
    }
    audit_logs {
        uuid id PK
        uuid user_id FK
        text action
        text entity_type
        text entity_id
        text version
        text summary
        timestamptz created_at
    }
    refresh_sessions {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at "nullable"
    }
```

---

## 3. Table & Constraint Reference (13 ORM Tables)

All tables live in schema **`coachplan`** (plus Alembic's `coachplan.alembic_version`). All primary keys are UUIDs generated via `uuid4`.

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `users` | Auth identity for Admin, Trainer, and Trainee | `code` UNIQUE, `user_code` UNIQUE, `must_change_password` NOT NULL, `email` UNIQUE (nullable, `email = lower(email)`), `role IN ('admin','trainer','trainee')`, `deleted_at IS NULL OR NOT is_active`, unique functional index `uq_users_username_lower` on `lower(username)`, partial index `ix_roster_name_code` on `(lower(name), code) WHERE deleted_at IS NULL AND role <> 'admin'` |
| `trainer_profiles` | Coach metadata | `user_id` UNIQUE FK → `users.id`, `trainer_id` UNIQUE |
| `trainee_profiles` | Trainee intake constraints & coach assignment | `user_id` UNIQUE FK → `users.id`, `trainee_id` UNIQUE, `assigned_trainer_id` nullable FK → `trainer_profiles.id`, `days_per_week BETWEEN 1 AND 7`, `experience_level IN ('beginner','intermediate','advanced')`, `goals IN ('strength','hypertrophy','endurance')` |
| `equipment` | Gym station inventory | `name` UNIQUE, `updated_by` FK → `users.id`, CHECK `units_total > 0 AND units_operational BETWEEN 0 AND units_total AND is_available = (units_operational > 0)` |
| `exercises` | Verified exercise catalogue | `code` UNIQUE, `name` UNIQUE, `contraindications` JSONB, `details` JSONB (`movement_pattern`, `coaching_cue`, `safe_regression`, defaults) |
| `exercise_equipment` | Many-to-many exercise ↔ equipment join table | Composite PK `(exercise_id, equipment_id)` |
| `workout_plans` | Single plan container per trainee | `trainee_id` UNIQUE FK → `trainee_profiles.id`, `trainer_id` FK → `trainer_profiles.id`, composite FK `active_version_for_plan` `(id, active_version_id)` → `workout_plan_versions(plan_id, id)` |
| `workout_plan_versions` | Immutable versioned plan snapshots | UNIQUE `(plan_id, version_number)`, UNIQUE `(plan_id, id)`, status CHECK `('DRAFT','ACTIVE','PAUSED','RETIRED','REJECTED','REVISION_REQUESTED','SUPERSEDED')`, partial unique index `unique_current_version` (`ACTIVE`/`PAUSED`), partial unique index `unique_open_draft` (`DRAFT`) |
| `workout_plan_items` | Relational rows mirroring version exercises | UNIQUE `(plan_version_id, day_number, position)`, CHECK `sets > 0 AND day_number BETWEEN 1 AND 7 AND intensity_rpe BETWEEN 1 AND 10 AND rest_seconds >= 0` |
| `plan_reviews` | Trainer approve/reject/revise audit records | `version_id` FK → `workout_plan_versions.id`, `reviewer_id` FK → `users.id` |
| `workout_logs` | Daily trainee workout completion & feedback | `session_key` UNIQUE, UNIQUE `(trainee_id, scheduled_date)`, CHECK `completion_status IN ('Completed','Missed')`, indexes on `scheduled_date` |
| `audit_logs` | Immutable action trail | `user_id` FK → `users.id`, indexed on `entity_id` and `created_at` |
| `refresh_sessions` | Revocable refresh JWT digests | `token_hash` UNIQUE (SHA-256), indexed on `expires_at` |

---

## 4. Alembic Migration Workflow

Linear migration history (no gaps or divergent heads):

| Revision | Down Revision | Description | File |
| --- | --- | --- | --- |
| `c78cc4eaeb32` | `None` | Initial 13-table `coachplan` schema & constraints | `backend/alembic/versions/c78cc4eaeb32_initial.py` |
| `b8c3d592a1e4` | `c78cc4eaeb32` | Case-insensitive `username` account column & unique index | `backend/alembic/versions/b8c3d592a1e4_username_accounts.py` |
| `da6f521906ab` | `b8c3d592a1e4` | Partial index `ix_roster_name_code` for paged roster sorting | `backend/alembic/versions/da6f521906ab_roster_index.py` |
| `f31ac48e2b07` | `da6f521906ab` | Generated login IDs and first-password gate (head) | `backend/alembic/versions/f31ac48e2b07_unified_login.py` |

### Updating an existing installation

Use an isolated restore first. An active installation requires explicit owner approval and a verified recovery point. Schedule a quiet window and stop writers because this migration takes an exclusive lock on `coachplan.users`. Confirm the database identity and schema revision before running any upgrade.

The migration adds non-null `user_code` (text, unique) and `must_change_password` (boolean, default false). Three PostgreSQL sequences start at 101. A trigger generates immutable uppercase IDs, skips existing usernames, reserves ID-shaped names for future logins and sets the flag for new trainer and trainee rows. The backfill walks all users in creation time and UUID order. It leaves existing flags false and verifies distinct IDs against the original row count. Profile codes, UUIDs, hashes and foreign keys are unchanged. Gaps are expected after failed inserts. Existing audit events already record successful password changes.

With the virtual environment active in `backend/`, use these commands only against the intended target.
```powershell
alembic current            # Check applied revision
alembic heads              # Confirm single head (f31ac48e2b07)
alembic upgrade head       # Apply pending migrations inside coachplan schema
alembic check              # Confirm ORM models match migrations
```

After upgrading, run `alembic current` again. Before opening sign-in, compare these counts with the original total. The first three counts should agree and the last should be zero.

```sql
SELECT count(*) AS accounts, count(user_code) AS assigned,
       count(DISTINCT lower(user_code)) AS unique_ids,
       count(*) FILTER (WHERE must_change_password) AS pending
FROM coachplan.users;
```

Rollback rehearsal uses `alembic downgrade da6f521906ab` on an isolated copy. It removes the two columns, trigger, function and sequences. It refuses to remove the gate if any temporary password is outstanding. It does not undo password changes. After real use, prefer a coordinated recovery with an approved backup because regenerated sign-in IDs can differ. Never reseed an existing installation as part of this migration.

`backend/alembic/env.py` configures `include_schemas=True`, `version_table_schema="coachplan"`, and filters `include_name` to `coachplan` only so Supabase system schemas are never touched.

---

## 5. Initialization & Seeding

### Development Seed (`backend/app/db/seed.py`)
- Disabled when `APP_ENV=production` (raises `RuntimeError`).
- Reads `SEED_ADMIN_USERNAME` and `SEED_ADMIN_PASSWORD` privately from `backend/.env`.
- Runs atomically inside `pg_advisory_xact_lock(160061)`.
- Idempotent: creates one initial admin only if none exists (never resets existing passwords), adds any missing entries from the 8 canonical `Gear` types, and inserts missing verified exercises from `backend/app/db/development.json` (20 fixtures). Never creates sample trainers, trainees, plans, or logs.

```powershell
python -m app.db.seed
```

### Production Admin Bootstrap (`backend/app/db/admin.py`)
In production, **skip `seed.py`** and run the interactive bootstrap once in a trusted shell:
```powershell
python -m app.db.admin
```
Prompts securely via `getpass` for a 12–256 character admin password and refuses to run if an admin already exists. Production startup (`app/main.py` lifespan) refuses to boot while an active `development_only` admin exists.
