# AI/ML Integration Guide

Documents the **full-stack integration contract** between the CoachPlan FastAPI backend and Samson A's external AI/ML workout recommendation engine. The AI/ML model itself is maintained separately (e.g., `ai/` PR #1) and is not modified by this documentation.

---

## 1. Current Integration Status

- **Status:** **Adapter implemented; external ML model not yet connected in runtime configuration.**
- **Implemented Boundary:**
  - `backend/app/services/ml_service.py` (`recommend` and `generate_plan`)
  - `backend/app/services/workout_generator.py` (`build_eligible_pool`, `WorkoutGenerator` protocol, `RuleBasedGenerator`)
- **Temporary Testing Mode:** `ML_MODE=rule_based` (or `ML_MODE=mock` in development) allows the entire Admin, Trainer, and Trainee portals to run end-to-end against live database exercises while clearly labeling drafts as **Rule-Based** rather than **ML Recommendation**.

---

## 2. Implemented Configuration Modes (`ML_MODE`)

Configured in `backend/.env` (see `backend/.env.example`):

| `ML_MODE` | Behavior | Draft `source` Label | Production Allowed? |
| --- | --- | --- | --- |
| `module` *(default)* | Imports `ML_MODULE` (default `ml:recommend`) via `importlib` and calls it synchronously with the 7-field `Constraints` dict. | `"ML"` (or `"RULE-BASED (ML Fallback)"` on fallback) | Yes |
| `api` | Sends HTTP `POST` JSON to `ML_SERVICE_URL` (`httpx.post`, 10s timeout). | `"ML"` (or `"RULE-BASED (ML Fallback)"` on fallback) | Yes (`https://` required) |
| `rule_based` | Uses `RuleBasedGenerator` over the live DB eligible exercise pool. | `"RULE-BASED"` | Yes |
| `mock` | Uses `RuleBasedGenerator` over the live DB eligible exercise pool (development/testing label). | `"RULE-BASED (DEV MOCK)"` | **No** (blocked in prod) |
| `disabled` | Returns `HTTP 503`; trainers can still create manual drafts via `POST /api/workouts/manual-draft`. | — | Yes |

- **Optional Fallback (`ML_FALLBACK_TO_RULES`):** Default `false`. When set to `true` in `module` or `api` mode, an unreachable/invalid ML response falls back cleanly to `RuleBasedGenerator` and tags the draft `"RULE-BASED (ML Fallback)"` with an explicit safety flag.

---

## 3. Exact Request Contract (Implemented — 7 Fields, Zero PII)

FastAPI **never** sends `name`, `email`, `gender`, `password`, or a database session to the external ML module/service. Before calling ML, FastAPI confirms the saved trainee profile matches the request and `restriction_data_confirmed === true` (`409` otherwise).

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

| Field | Type | Allowed Values |
| --- | --- | --- |
| `trainee_id` | `string` | Pattern `^[a-zA-Z0-9_-]{3,48}$` |
| `experience_level` | `enum` | `"beginner"` \| `"intermediate"` \| `"advanced"` |
| `goals` | `enum` | `"hypertrophy"` \| `"strength"` \| `"endurance"` |
| `restrictions` | `enum[]` (unique) | `"knee_injury"` \| `"shoulder_injury"` \| `"lower_back_injury"` \| `"elbow_injury"` \| `"wrist_injury"` |
| `restriction_data_confirmed` | strict `boolean` | Must be `true` to invoke recommendation |
| `available_equipment` | `enum[]` (unique, min 1) | `"bodyweight"` \| `"dumbbell"` \| `"barbell"` \| `"bench"` \| `"cable_machine"` \| `"leg_press_machine"` \| `"kettlebell"` \| `"resistance_band"` |
| `days_per_week` | strict `integer` | `1` to `7` |

---

## 4. Exact Expected Output Contract (Implemented Pydantic `TypeAdapter`)

The ML module or HTTP endpoint **must** return either a **`Recommendation`** or an **`Abstention`** matching `backend/app/schemas/__init__.py` (`extra="forbid"`):

### Success (`Recommendation`)
```json
{
  "status": "success",
  "rationale": "Selected hip-hinge and upper-pull movements avoiding shoulder overhead load.",
  "safety_flags": ["Filtered contraindications for: shoulder injury"],
  "exclusions": [
    {
      "exercise_name": "Incline Dumbbell Press",
      "reason_type": "restriction",
      "triggered_by": "shoulder_injury",
      "replacement_used": "Chest-Supported Dumbbell Row"
    }
  ],
  "days": [
    {
      "day_number": 1,
      "day_label": "Day 1 · Full Body A",
      "focus": "Posterior & Pull",
      "estimated_minutes": 35,
      "exercises": [
        {
          "exercise_id": "EX-001",
          "sets": 4,
          "reps": "5-7",
          "rpe": 8.0,
          "rest_seconds": 120
        }
      ]
    }
  ]
}
```
- `days` must contain consecutive `day_number` values `1..days_per_week`.
- `exercise_id` values must exist and be `is_verified=true` in `coachplan.exercises`.
- `sets`: strict int `1..20`; `rpe`: float `1..10`; `rest_seconds`: strict int `0..900`; `estimated_minutes`: strict int `1..300`.

### Abstention (`Abstention`)
```json
{
  "status": "abstained",
  "missing_information": [
    "No verified exercise matches the selected equipment and restriction constraints."
  ]
}
```
When `status == "abstained"`, FastAPI returns `200 OK` without creating or overwriting a draft plan.

---

## 5. Final Backend Safety Validation & Approval Gate

Every ML response—never trusted blindly—passes through:
1. **Schema Validation:** `TypeAdapter(Recommendation | Abstention).validate_python(result)` (invalid JSON/shape → `503` or fallback if enabled).
2. **Concurrency Re-Check:** After the external ML call returns (run outside the lock), FastAPI acquires `pg_advisory_xact_lock(160061)` and verifies the plan head, trainer active status, and trainee `updated_at` have not changed (`409` on conflict).
3. **Database Validation (`workouts.validate`):** Verifies every returned `exercise_id` exists, `is_verified == true`, `contraindications` is valid (fail-closed), `experience_level` does not exceed trainee's level, zero restriction conflicts, and **all** required equipment pieces are both selected by the trainee and `is_available == true` in the live gym inventory.
4. **Human-in-the-Loop Approval:** Saved plans always start as `DRAFT`. Trainees only see a plan after their assigned trainer clicks **Approve** (`POST /api/workouts/{plan_id}/approve`), which re-runs `workouts.validate` before transitioning status to `ACTIVE`.

---

## 6. Pending / Proposed Contract Items (Not Yet Finalized With AI/ML Team)

The following items are **proposed extensions** and are **not yet agreed upon or implemented** in `backend/app/services/ml_service.py`:
- Passing live **out-of-service gym equipment** into the ML request (currently ML only sees `available_equipment` from the trainee's saved profile; backend rejects disabled gear afterward during `workouts.validate`).
- Passing **catalogue exercise IDs dynamically** so the ML model never suggests an unseeded or withdrawn exercise ID.
- Passing **optional `gender`** or **historical adherence/feedback signals** (deliberately excluded from the current 7-field PII-free contract until agreed upon).
- **HTTP authentication header / API key** for `ML_MODE=api` if the external ML endpoint requires bearer auth in production.
- **Model version metadata** (`model_version`) persisted alongside `workout_plan_versions.source`.

---

## 7. Steps to Connect Samson A's Model When Ready

1. Ensure the model exposes either a Python callable matching `def recommend(payload: dict) -> dict` or an HTTPS `POST` endpoint accepting the 7-field `Constraints` JSON.
2. Confirm returned `exercise_id` codes match `coachplan.exercises.code` (`EX-001`–`EX-020` in the seeded catalogue).
3. Set `ML_MODE=module` + `ML_MODULE=<package>:<callable>` (or `ML_MODE=api` + `ML_SERVICE_URL=https://...`) in `backend/.env`.
4. Optionally set `ML_FALLBACK_TO_RULES=true` for resilient fallback during outages.
5. Restart FastAPI and verify via `POST /api/workouts/generate` that drafts are tagged `"ML"` and still require trainer approval.
