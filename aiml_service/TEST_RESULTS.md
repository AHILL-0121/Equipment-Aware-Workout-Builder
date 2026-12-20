# PS16 AI/ML Service — Test Results

**Phase:** 3 implementation validation  
**Test date:** 20 Dec 2026  
**Command:** `python3 -m unittest discover -s tests -v`  
**Result:** 23 tests passed, 0 failed. Python compilation also passed with `python3 -m compileall -q app.py schemas.py engine.py tests`.

## Four required profiles

| Profile | Input focus | Expected and observed result |
|---|---|---|
| Beginner + knee injury | Confirmed `knee_injury`; dumbbell, bench and bodyweight | `SUCCESS`; no selected exercise has `knee_injury` in its contraindication tags; status remains `DRAFT`. |
| Intermediate + no restrictions | Confirmed empty restrictions; full equipment; strength and hypertrophy goals | `SUCCESS`; three-day push/pull/legs plan with exercises on each day. |
| Unconfirmed restrictions | `restriction_data_confirmed: false` | `ABSTENTION`; high-severity safety flag; `draft_workout: null`. |
| Limited equipment | Kettlebell only | Minimal `SUCCESS` draft from matching catalog entries; selected exercises require only available equipment. |

## Edge cases and validation

- Low adherence at `0.49` returns an adjustment suggestion and low intensity; the exact threshold `0.50` does not trigger the adjustment.
- Empty goal list uses the general-fitness rationale and conservative fallback prescription.
- One and seven requested training days produce the requested number of plan days.
- Unsupported equipment, restrictions, or goals, and invalid days/session-duration/adherence values are rejected with HTTP `422`.
- Existing tests also cover missing/empty catalog outcomes, restriction/equipment filtering, rank scoring and tie order, goal prescriptions, rationale, and successful API response shape.

## Test files

- `tests/test_profiles.py` — four profiles and API edge cases.
- `tests/test_filters.py` — abstention and hard-filter tests.
- `tests/test_ranker.py` — 0–100 score components and ordering.
- `tests/test_assembler.py` — prescriptions, rationale, plan assembly and endpoint.
- `tests/test_catalog.py` — catalog size, IDs, vocabularies and filtering.

## Notes

The tests use synthetic adult-style profile inputs; no real trainee records or nutrition features are used. The catalog contraindication tags are project screening rules, not medical diagnoses or individualized clinical advice. Trainer review and approval remain the FSD application's responsibility.
