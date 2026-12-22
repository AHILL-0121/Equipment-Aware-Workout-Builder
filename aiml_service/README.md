# PS16 AI/ML Workout Recommendation Service

FastAPI service for **PS 16: Equipment-Aware Personal Training Workout Builder**. It accepts a trainee profile from the FSD backend, applies safety filters, ranks compatible catalog entries, and returns a structured workout **draft**. The service never activates a plan; trainer approval and trainee visibility are handled by the FSD application.

## Ownership boundary

**This repository/folder is Samson A's AI/ML work:** the `/recommend` API, request/response validation, deterministic hard filters, explainable ranker, workout assembly, rationales, and the seed exercise catalog.

**Kalyanakumar M's FSD work is separate:** Next.js UI, the primary FastAPI backend, PostgreSQL persistence, calling this service, trainer review/approval, and controlling which plan is visible to a trainee. This service does not implement UI, user accounts, database storage, or nutrition.

## Requirements

- Python 3.10 or newer
- `pip`

## Install and run locally

From this directory:

```bash
python -m venv .venv
source .venv/bin/activate       # Windows PowerShell: .venv\\Scripts\\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app:app --reload --port 8001
```

Open `http://127.0.0.1:8001/docs` for interactive API documentation. The liveness route is `GET /health`.

## API

`POST /recommend` accepts a JSON request with the locked field names:

```json
{
  "trainee_id": "T001",
  "experience_level": "beginner",
  "goals": ["hypertrophy"],
  "restrictions": ["knee_injury"],
  "restriction_data_confirmed": true,
  "available_equipment": ["dumbbell", "bodyweight", "bench"],
  "days_per_week": 3,
  "session_duration_min": 60,
  "completed_exercise_ids": [],
  "adherence_rate": 0.7
}
```

The response uses the locked contract fields: `status`, `abstention`, `trainee_id`, `plan_status`, `safety_flags`, `adjustment_suggestion`, `draft_workout`, and `filtered_summary`. `plan_status` is always `DRAFT`. The service returns `SUCCESS`, `ABSTENTION`, or `NO_SUITABLE_EXERCISES`.

### Pipeline summary

1. If `restriction_data_confirmed` is false, return `ABSTENTION` and no draft.
2. Keep exercises only when every required equipment item is available.
3. Remove exercises with contraindication tags matching confirmed restrictions.
4. Rank remaining exercises from 0–100 using 50% goal match, 30% difficulty fit, and 20% novelty.
5. Assemble days and goal/experience-based sets, reps, intensity and rest; include a short rationale per exercise.
6. If adherence is below 0.5, reduce intensity and sets conservatively.

The ranker is deterministic and rule-based; it is not a trained machine-learning model. A score supports ordering, not a medical judgment.

## Locked dropdown values

- Experience: `beginner`, `intermediate`, `advanced`
- Goals: `hypertrophy`, `strength`, `endurance`
- Equipment: `bodyweight`, `dumbbell`, `barbell`, `bench`, `cable_machine`, `leg_press_machine`, `kettlebell`, `resistance_band`
- Restrictions: `knee_injury`, `shoulder_injury`, `lower_back_injury`, `elbow_injury`, `wrist_injury`

The request schema rejects values outside these lists with HTTP `422`. FSD should present these values as controlled dropdowns, not free-text input.

## Tests

Run the automated tests from this directory:

```bash
python -m unittest discover -s tests -v
```

The tests cover the four agreed trainee profiles, validation and edge cases, hard filters, scoring, assembly, catalog consistency, and response contract. Latest recorded results are in [`TEST_RESULTS.md`](TEST_RESULTS.md).

## FSD integration handshake

The FSD backend can call `POST http://localhost:8001/recommend` during local development. In a deployed environment, configure the service base URL outside the source code. Save only `SUCCESS` results as drafts. Do not save drafts for `ABSTENTION` or `NO_SUITABLE_EXERCISES`. FSD performs trainer approval and changes status to active; this AI/ML service always returns `DRAFT`.

## Safety and limitations

- Use only adult synthetic profiles in development and demonstrations; do not include real trainee data in test fixtures.
- No nutrition feature is included.
- A restriction must be confirmed by a trainer before recommendations are made; the service abstains otherwise.
- Contraindication tags are deterministic screening rules for this project, not diagnosis or clinical advice. The catalog and generated draft require qualified trainer review.
- Static catalog, fixed scoring weights and prescription table; no learned personalization or real-time adherence loop.
- Never expose this development API directly to public traffic without the FSD team's deployment, authentication, network and privacy controls.
