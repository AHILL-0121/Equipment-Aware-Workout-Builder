"""Safety gate and deterministic hard filters for the PS16 exercise catalog."""
import json
from pathlib import Path
from typing import Any

from schemas import RecommendationRequest

CATALOG_PATH = Path(__file__).parent / "data" / "exercises.json"
LEVEL_ORDER = {"beginner": 0, "intermediate": 1, "advanced": 2}


def score_components(
    exercise: dict[str, Any],
    goals: list[str],
    experience_level: str,
    completed_exercise_ids: list[str],
) -> dict[str, int]:
    """Calculate transparent 0-100 component scores and their weighted total."""
    exercise_goals = set(exercise.get("goal_tags", []))
    requested_goals = set(goals)
    goal_match = (
        round(100 * len(exercise_goals & requested_goals) / len(goals))
        if goals
        else 0
    )

    exercise_level = LEVEL_ORDER.get(exercise.get("difficulty"), 1)
    trainee_level = LEVEL_ORDER[experience_level]
    level_gap = abs(exercise_level - trainee_level)
    difficulty_match = {0: 100, 1: 50, 2: 10}[level_gap]

    novelty = 50 if exercise.get("exercise_id") in set(completed_exercise_ids) else 100
    total = round(0.5 * goal_match + 0.3 * difficulty_match + 0.2 * novelty)
    return {
        "goal_match": goal_match,
        "difficulty_match": difficulty_match,
        "novelty": novelty,
        "score": max(0, min(100, total)),
    }


def score_exercise(
    exercise: dict[str, Any],
    goals: list[str],
    experience_level: str,
    completed_exercise_ids: list[str],
) -> int:
    """Return the exercise's explainable overall score from 0 through 100."""
    return score_components(
        exercise, goals, experience_level, completed_exercise_ids
    )["score"]


def rank_exercises(
    exercises: list[dict[str, Any]],
    goals: list[str],
    experience_level: str,
    completed_exercise_ids: list[str],
) -> list[dict[str, Any]]:
    """Attach score evidence and return exercises highest-scoring first.

    Python's stable sort preserves catalog order for equal scores, making ties
    deterministic and easy to reproduce in tests and demos.
    """
    ranked = []
    for exercise in exercises:
        components = score_components(
            exercise, goals, experience_level, completed_exercise_ids
        )
        ranked.append({**exercise, "score": components["score"], "score_components": components})
    return sorted(ranked, key=lambda exercise: exercise["score"], reverse=True)


def load_catalog() -> list[dict[str, Any]]:
    """Load the seed catalog. A missing catalog is treated as empty, never guessed."""
    if not CATALOG_PATH.exists():
        return []
    with CATALOG_PATH.open(encoding="utf-8") as catalog_file:
        catalog = json.load(catalog_file)
    if not isinstance(catalog, list):
        raise ValueError("Exercise catalog must be a JSON list")
    return catalog


def hard_filter(
    catalog: list[dict[str, Any]],
    available_equipment: list[str],
    restrictions: list[str],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Return exercises after equipment and then restriction filtering.

    Equipment is a subset check: an exercise remains only when every required
    item is available. Restriction filtering then removes any contraindicated
    tag that intersects the trainee's confirmed restrictions.
    """
    equipment = set(available_equipment)
    restriction_set = set(restrictions)

    after_equipment = [
        exercise
        for exercise in catalog
        if set(exercise.get("required_equipment", [])).issubset(equipment)
    ]
    after_restrictions = [
        exercise
        for exercise in after_equipment
        if set(exercise.get("contraindicated_tags", [])).isdisjoint(restriction_set)
    ]
    return after_equipment, after_restrictions


def assign_sets_reps(
    experience_level: str, primary_goal: str
) -> tuple[int, int, str, int]:
    """Return sets, reps, intensity and rest seconds for the selected goal."""
    prescription = {
        ("beginner", "hypertrophy"): (3, 12, "moderate", 60),
        ("beginner", "strength"): (3, 8, "moderate", 90),
        ("beginner", "endurance"): (2, 15, "low", 30),
        ("intermediate", "hypertrophy"): (4, 10, "moderate", 60),
        ("intermediate", "strength"): (5, 5, "high", 120),
        ("intermediate", "endurance"): (3, 15, "moderate", 45),
        ("advanced", "hypertrophy"): (4, 10, "high", 60),
        ("advanced", "strength"): (5, 5, "high", 120),
        ("advanced", "endurance"): (3, 20, "moderate", 30),
    }
    return prescription.get((experience_level, primary_goal), (3, 10, "moderate", 60))


def make_rationale(exercise: dict[str, Any], request: RecommendationRequest) -> str:
    """Explain equipment fit, matched goal, level fit and restriction screening."""
    matched_goals = sorted(set(exercise.get("goal_tags", [])) & set(request.goals))
    goal_text = ", ".join(matched_goals) if matched_goals else "general fitness"
    equipment_text = ", ".join(exercise.get("required_equipment", [])) or "none"
    difficulty = exercise.get("difficulty", "unspecified")
    return (
        f"Selected {exercise['name']}: equipment [{equipment_text}] is available, "
        f"matches goal [{goal_text}], difficulty '{difficulty}' suits "
        f"{request.experience_level} level, and no restriction conflict was found."
    )


def assemble_workout(
    ranked_exercises: list[dict[str, Any]], request: RecommendationRequest
) -> tuple[dict[str, Any], list[dict[str, str]], str | None, int]:
    """Distribute ranked exercises into days and apply conservative adherence adjustment."""
    focus_order = ["push", "pull", "legs", "core"]
    focuses = (
        ["push", "pull", "legs"]
        if request.days_per_week == 3
        else [focus_order[index % len(focus_order)] for index in range(request.days_per_week)]
    )
    per_day_limit = 4 if request.session_duration_min >= 75 else 3
    buckets: dict[str, list[dict[str, Any]]] = {focus: [] for focus in focus_order}
    for exercise in ranked_exercises:
        buckets.setdefault(exercise.get("movement_pattern", "other"), []).append(exercise)

    low_adherence = request.adherence_rate is not None and request.adherence_rate < 0.5
    adjustment = (
        "Adherence below 50%. Intensity reduced to low and sets reduced by 1."
        if low_adherence
        else None
    )
    primary_goal = request.goals[0] if request.goals else "hypertrophy"
    plan_days = []
    flags: list[dict[str, str]] = []
    selected_count = 0

    for day_index, focus in enumerate(focuses):
        chosen: list[dict[str, Any]] = []
        preferred = buckets.get(focus, [])
        while preferred and len(chosen) < min(2, per_day_limit):
            chosen.append(preferred.pop(0))
        for pattern in focus_order + [key for key in buckets if key not in focus_order]:
            candidates = buckets.get(pattern, [])
            while candidates and len(chosen) < per_day_limit:
                chosen.append(candidates.pop(0))

        day_exercises = []
        for exercise in chosen:
            sets, reps, intensity, rest_seconds = assign_sets_reps(
                request.experience_level, primary_goal
            )
            if low_adherence:
                sets = max(2, sets - 1)
                intensity = "low"
            if LEVEL_ORDER.get(exercise.get("difficulty"), 1) > LEVEL_ORDER[request.experience_level]:
                flags.append({
                    "type": "DIFFICULTY_ABOVE_LEVEL",
                    "severity": "low",
                    "exercise_id": exercise["exercise_id"],
                    "message": f"{exercise['name']} may be challenging for this trainee's experience level.",
                })
            day_exercises.append({
                "exercise_id": exercise["exercise_id"],
                "name": exercise["name"],
                "sets": sets,
                "reps": reps,
                "intensity": intensity,
                "rest_seconds": rest_seconds,
                "score": exercise["score"],
                "rationale": make_rationale(exercise, request),
            })
            selected_count += 1
        plan_days.append({"day": f"Day {day_index + 1}", "focus": focus, "exercises": day_exercises})

    return (
        {"days_per_week": request.days_per_week, "weekly_plan": plan_days},
        flags,
        adjustment,
        selected_count,
    )


def evaluate_request(
    request: RecommendationRequest,
    catalog: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    """Return a locked-contract failure result, or None if ranking may proceed."""
    if not request.restriction_data_confirmed:
        return {
            "status": "ABSTENTION",
            "abstention": True,
            "trainee_id": request.trainee_id,
            "plan_status": "DRAFT",
            "safety_flags": [
                {
                    "type": "MISSING_RESTRICTION_DATA",
                    "severity": "high",
                    "message": "Trainer must confirm restriction data before a workout draft can be generated.",
                }
            ],
            "adjustment_suggestion": None,
            "draft_workout": None,
            "filtered_summary": None,
        }

    all_exercises = load_catalog() if catalog is None else catalog
    after_equipment, after_restrictions = hard_filter(
        all_exercises,
        request.available_equipment,
        request.restrictions,
    )
    if not after_restrictions:
        return {
            "status": "NO_SUITABLE_EXERCISES",
            "abstention": False,
            "trainee_id": request.trainee_id,
            "plan_status": "DRAFT",
            "safety_flags": [
                {
                    "type": "NO_EXERCISES_AVAILABLE",
                    "severity": "high",
                    "message": "No catalog exercises passed the equipment and restriction filters.",
                }
            ],
            "adjustment_suggestion": None,
            "draft_workout": None,
            "filtered_summary": {
                "total_catalog": len(all_exercises),
                "after_equipment_filter": len(after_equipment),
                "after_restriction_filter": 0,
                "selected": 0,
            },
        }

    ranked = rank_exercises(
        after_restrictions,
        request.goals,
        request.experience_level,
        request.completed_exercise_ids,
    )
    workout, safety_flags, adjustment, selected_count = assemble_workout(ranked, request)
    return {
        "status": "SUCCESS",
        "abstention": False,
        "trainee_id": request.trainee_id,
        "plan_status": "DRAFT",
        "safety_flags": safety_flags,
        "adjustment_suggestion": adjustment,
        "draft_workout": workout,
        "filtered_summary": {
            "total_catalog": len(all_exercises),
            "after_equipment_filter": len(after_equipment),
            "after_restriction_filter": len(after_restrictions),
            "selected": selected_count,
        },
    }
