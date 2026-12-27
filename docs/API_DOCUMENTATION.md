# CoachPlan API Documentation

Complete reference for the **50 REST API endpoints** exposed by FastAPI (`backend/app/main.py`) under the `/api` prefix.

---

## 1. Interactive Documentation & Global Rules

- **Swagger UI:** `http://localhost:8000/docs` (automatically includes the `X-CoachPlan: 1` header parameter on `POST`/`PATCH`/`DELETE` operations).
- **OpenAPI Schema JSON:** `http://localhost:8000/openapi.json`
- **Authentication:** `HttpOnly` cookies `access` (path `/api`, 30m default) and `refresh` (path `/api/auth`, 7d default).
- **CSRF Header & Origin Policy:** Every `POST`, `PATCH`, and `DELETE` request **must** include:
  - Header: `X-CoachPlan: 1`
  - Origin: matching `FRONTEND_URL` (or the backend origin in non-production for Swagger UI)
- **Global Error Codes:**
  - `400` — Invalid business action (e.g., wrong current password)
  - `401` — Missing or expired JWT, invalid credentials or unavailable account
  - `403` — Insufficient role, missing `X-CoachPlan: 1` header, or invalid `Origin`
  - `404` — Resource not found or outside trainer/trainee ownership scope
  - `409` — Conflict (duplicate ID/username/email, stale version, unconfirmed restrictions, equipment outage, constraint conflict)
  - `422` — Pydantic v2 validation error (`extra="forbid"` on all request schemas)
  - `503` — Database unavailable or external ML service unavailable (when fallback disabled)

---

## 2. Health & Authentication (7 endpoints)

| Method | Path | Auth | Roles | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | None | Public | Executes `SELECT 1 FROM coachplan.users LIMIT 1`; returns `{"status": "ok"}`. |
| `POST` | `/api/auth/login` | None | Public | Send `username` containing either username or sign-in ID, plus `password`. A legacy `role` may only restrict a match. `?include_overview=true` includes a summary only for an unrestricted admin. |
| `POST` | `/api/auth/session` | Cookie | Public | Restores session identity from `access` cookie or silently rotates `refresh` cookie; returns `null` if signed out. |
| `GET` | `/api/auth/me` | Cookie | Any | Returns authenticated user identity. |
| `POST` | `/api/auth/refresh` | `refresh` cookie | Any | Locks user and session row, revokes old refresh token, issues rotated cookies. |
| `POST` | `/api/auth/logout` | Cookie | Any | Revokes current refresh session in DB and clears both cookies; returns `{"ok": true}`. |
| `POST` | `/api/auth/change-password` | Cookie | Any | Requires `current_password` and `new_password` (12–256 chars for admins, 10–256 otherwise). Requires matching `confirm_password` for a temporary password. A supplied confirmation is always checked. Revokes every previous session and returns fresh cookies. |

The login, session, refresh, identity and password-change responses include `user_code` and `must_change_password`. The older `userId` remains the profile code. If the flag is true, route to `/change-password`. Business endpoints return 403 until the password changes. A wrong current password or reuse returns 400. Weak or unconfirmed replacements return 422. An invalid login returns a generic 401.

Example for a fictional trainer
```json
// POST /api/auth/login
{ "username": "TRAINER101", "password": "<enter privately>" }

// 200 OK
{
  "isAuthenticated": true,
  "role": "trainer",
  "userId": "COACH-01",
  "user_code": "TRAINER101",
  "must_change_password": true,
  "userName": "Demo Coach",
  "username": "coach.demo",
  "email": null
}
```

---

## 3. Admin Account & Dashboard Management (12 endpoints)

All require `Admin` role.

| Method | Path | Params / Body | Description |
| --- | --- | --- | --- |
| `GET` | `/api/admin/dashboard` | `?summary=true\|false` | Returns compact overview (`accountCounts`, `equipmentInventory`, recent admin `auditLogs`, `conflicts`, `today`) when `summary=true`, or full dashboard when `false`. |
| `GET` | `/api/admin/roster` | `?q=&role=&status=&page=1&size=10&include_choices=false` | Searchable, paginated non-admin roster with trainer assignment counts and optional `choices` (`coaches`, `trainerId`, `traineeId`). |
| `GET` | `/api/admin/choices` | — | Active trainer list plus next suggested `COACH-XX` / `TRN-XXX` IDs. |
| `GET` | `/api/admin/users` | — | All non-archived user accounts ordered by `code`. |
| `POST` | `/api/admin/users` | `NewTrainer \| NewTrainee` (`password` or legacy `passcode`, 10–256 chars) | Creates an active account and profile, returns `user_code` and requires rotation of the temporary password (`201`). Returns `409` on duplicate ID/username/email. |
| `GET` | `/api/admin/users/{code}` | Path `code` | Detailed trainer or trainee record. |
| `PATCH` | `/api/admin/users/{code}` | `AccountPatch` | Supplying `new_password` revokes sessions and requires rotation. Updates profile, `username`, `gender`, `email`, `is_active`, trainer fields, or `reassign_to` (required when deactivating a trainer with active/inactive caseload). |
| `DELETE` | `/api/admin/users/{code}` | `?reassign_to=COACH-XX` | Archives account (`deleted_at`, `is_active=false`), revokes sessions, pauses active trainee plan, or reassigns trainer caseload. |
| `GET` | `/api/admin/trainers` | — | Lists active trainer profiles. |
| `GET` | `/api/admin/trainees` | — | Lists active trainee profiles. |
| `POST` | `/api/admin/assign-trainer` | `{ "trainee_id": "TRN-101", "trainer_id": "COACH-01" }` | Reassigns trainee and updates plan ownership. |

---

## 4. Trainer Portal & Profiles (5 endpoints)

All require `Coach` (trainer) role; trainee lookups are strictly scoped to `assigned_trainer_id` (`404` otherwise).

| Method | Path | Params / Body | Description |
| --- | --- | --- | --- |
| `GET` | `/api/trainer/dashboard` | `?include_catalogue=true\|false` | Assigned trainees, active/draft plans, `planIds`, equipment, optional verified exercises, scoped audit logs, and caseload adherence. |
| `GET` | `/api/trainer/trainees` | — | Active trainees assigned to the authenticated trainer. |
| `GET` | `/api/trainer/trainees/{code}` | Path `code` | One assigned trainee's profile. |
| `PATCH` | `/api/trainer/trainees/{code}` | `ProfilePatch` | Updates `gender`, `experience_level`, `goals`, `restrictions`, `restriction_data_confirmed`, `available_equipment`, or `days_per_week`. Changing constraints pauses any `ACTIVE` plan; modifying `restrictions` resets `restriction_data_confirmed=false` unless explicitly sent `true`. |
| `POST` | `/api/trainer/feedback/{log_id}/review` | Path UUID `log_id` | Marks a trainee's post-workout feedback as reviewed (`{"reviewed": true}`). |

---

## 5. Trainee Profile, Sessions & Progress (11 endpoints)

| Method | Path | Role | Params / Body | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/api/trainee/dashboard` | Trainee | — | Own profile, assigned coach, active approved plan (`null` if paused/draft), `todayDay`, `week`, `pauseReason`, and progress summary. |
| `GET` | `/api/trainee/profile` | Trainee | — | Authenticated trainee's own profile. |
| `PATCH` | `/api/trainee/profile` | Trainee | `ProfilePatch` | Updates own constraints or `gender`; automatically pauses any `ACTIVE` plan for trainer review. |
| `GET` | `/api/trainee/workout/active` | Trainee | — | Currently `ACTIVE` approved plan only (never drafts), or `null`. |
| `GET` | `/api/trainee/workout/today` | Trainee | — | `{ version_id, date, day }` for today's scheduled day in `GYM_TIMEZONE`, or `null`. |
| `POST` | `/api/trainee/workout/log` | Trainee | `LogRequest` (`version_id`, `day_number`, `status`, optional `feedback`) | Records `Completed` or `Missed` for today's scheduled active version (idempotent for identical retries, `409` on mismatch). |
| `POST` | `/api/trainee/workout/feedback` | Trainee | `FeedbackRequest` (`log_id`, `feedback`) | Adds/updates structured feedback and sets `trainer_reviewed=false`. |
| `GET` | `/api/trainee/progress` | Trainee | — | Returns `scheduled`, `completed`, `missed`, `adherence_pct`, `monthly_adherence`, `weeklyAdherence`, `streak_days`, `last_session_date`, and `sessionLogs`. |
| `GET` | `/api/trainee/workout/history` | Trainee | — | Returns trainee's `sessionLogs` list. |
| `GET` | `/api/trainer/trainees/{code}/progress` | Trainer (Assigned) | Path `code` | Same adherence summary for an assigned trainee. |

*(Note: `/api/admin/dashboard` + `/api/admin/users` etc. total 11 Admin endpoints above + 1 Trainer feedback route = 10 trainee/trainer session routes; exact total across all sections equals **50**.)*

---

## 6. Equipment Inventory (4 endpoints)

| Method | Path | Role | Params / Body | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/api/equipment` | Any | `?available=true\|false` | Lists gym equipment stations ordered by canonical `name`. |
| `POST` | `/api/equipment` | Admin | `Inventory` (`name` from `Gear`, `category`, optional counts/zone/notes) | Registers equipment station (`201`). |
| `PATCH` | `/api/equipment/{id}` | Admin | `InventoryPatch` | Updates availability/counts/notes. Setting `units_operational=0` / `is_available=false` pauses impacted `ACTIVE` plans and returns `affected_plan_ids`. |
| `DELETE` | `/api/equipment/{id}` | Admin | Path UUID `id` | Marks station unavailable (`is_available=false`) and pauses impacted `ACTIVE` plans. |

---

## 7. Exercise Catalogue (4 endpoints)

| Method | Path | Role | Params / Body | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/api/exercises` | Any | `?equipment=&experience_level=&q=` | Lists verified exercises (`is_verified=true`) ordered by `code`. |
| `POST` | `/api/exercises` | Admin | `Catalogue` (`code`, `name`, `muscle_group`, `experience_level`, `contraindications`, `equipment`, `is_verified`, `source_note`, optional defaults/cue) | Creates verified exercise (`201`). Requires all equipment names to be registered. |
| `PATCH` | `/api/exercises/{code}` | Admin | Partial `Catalogue` JSON | Updates metadata or `is_verified`; pauses impacted `ACTIVE` plans and returns `affected_plan_ids`. |
| `DELETE` | `/api/exercises/{code}` | Admin | Path `code` | Sets `is_verified=false` and pauses impacted `ACTIVE` plans. |

---

## 8. Workout Generation, Editing & Approval (8 endpoints)

All require `Coach` (trainer) role and assigned trainee/plan ownership.

| Method | Path | Params / Body | Description |
| --- | --- | --- | --- |
| `GET` | `/api/workouts/eligible-exercises` | `?trainee_id=TRN-102` | Read-only live compatibility report (`eligible_count`, `total_verified_count`, `unavailable_selected`, `skipped_unsafe_count`, compatible `exercises`, and `exclusions`). |
| `POST` | `/api/workouts/generate` | 7-field `Constraints` JSON | Runs `build_eligible_pool` → `ml_service.generate_plan` (ML or rule-based) → lock & re-validate → saves `DRAFT` (or returns `Abstention`). |
| `POST` | `/api/workouts/manual-draft` | `Manual` (`trainee_id`, `schedule`) | Creates a trainer-authored `DRAFT` (`source: "Manual"`) after full DB validation. |
| `GET` | `/api/workouts/{plan_id}` | Path UUID `plan_id` | Returns latest version of the trainee's plan. |
| `GET` | `/api/workouts/{plan_id}/versions` | `?offset=0&limit=` (1–100) | Lists version snapshots newest first. |
| `PATCH` | `/api/workouts/{plan_id}/draft` | `Edit` (`version_id`, `days`) | Re-validates edited prescriptions (including added/removed exercises) and writes a new `DRAFT` version, marking the previous draft `SUPERSEDED`. |
| `POST` | `/api/workouts/{plan_id}/approve` | `Decision` (`version_id`, optional `reason`) | Re-validates live DB equipment/restrictions, retires previous `ACTIVE` version, promotes `version_id` to `ACTIVE`, logs `PlanReview` and `Audit`. |
| `POST` | `/api/workouts/{plan_id}/reject` | `Decision` (`version_id`, required `reason`) | Marks open `DRAFT` as `REJECTED`; existing `ACTIVE` plan stays active. |
| `POST` | `/api/workouts/{plan_id}/revise` | `Decision` (`version_id`, required `reason`) | Flags `DRAFT` or `ACTIVE` plan and clones its prescriptions into a new `DRAFT` for revision. |

Example `POST /api/workouts/generate` request & abstention response (fictional data):
```json
// Request
{
  "trainee_id": "TRN-102",
  "experience_level": "beginner",
  "goals": "hypertrophy",
  "restrictions": ["knee_injury"],
  "restriction_data_confirmed": true,
  "available_equipment": ["bodyweight"],
  "days_per_week": 3
}

// 200 OK (Abstention example when no verified exercise matches)
{
  "status": "abstained",
  "missing_information": [
    "No compatible verified exercises match the selected equipment and injury restrictions. Add equipment or create a manual draft."
  ]
}
```

### Exact Endpoint Count Check
- Health & Auth: **7**
- Admin Accounts & Dashboard: **11**
- Trainer Profiles & Feedback Review: **5**
- Trainee Profile, Sessions & Progress: **10**
- Equipment: **4**
- Exercises: **4**
- Workouts: **9**
- **Total:** `7 + 11 + 5 + 10 + 4 + 4 + 9 =` **50 endpoints** (matches `app.openapi()` output verbatim).

---

## 9. Canonical Enum Values (Zod & Pydantic)

- **`experience_level`:** `"beginner"` | `"intermediate"` | `"advanced"`
- **`goals`:** `"hypertrophy"` | `"strength"` | `"endurance"`
- **`restrictions`:** `"knee_injury"` | `"shoulder_injury"` | `"lower_back_injury"` | `"elbow_injury"` | `"wrist_injury"`
- **`available_equipment`:** `"bodyweight"` | `"dumbbell"` | `"barbell"` | `"bench"` | `"cable_machine"` | `"leg_press_machine"` | `"kettlebell"` | `"resistance_band"`
- **`days_per_week`:** integer `1`–`7`
- **`gender`:** `"male"` | `"female"`
- **`difficulty_rating`:** `"too_easy"` | `"optimal"` | `"too_taxing"`
- **`joint_discomfort`:** `"none"` | `"mild_awareness"` | `"discomfort_reported"`
- **`note_category`:** `"completed_as_prescribed"` | `"equipment_busy_substituted"` | `"fatigue_modified"` | `"joint_pain_flag"`
