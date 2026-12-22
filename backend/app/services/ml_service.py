"""Boundary to Samson's external ML implementation plus modular rule-based fallback.

No PII and no database session are ever passed into the external ML module or API.
"""

from __future__ import annotations

import logging
import re
from importlib import import_module

import httpx
from fastapi import HTTPException
from pydantic import TypeAdapter

from app.core.config import settings
from app.schemas import Abstention, Constraints, Recommendation
from app.services.workout_generator import EligiblePool, ExerciseCandidate, RuleBasedGenerator

logger = logging.getLogger(__name__)
response_schema = TypeAdapter(Recommendation | Abstention)

_INTENSITY_TO_RPE: dict[str, float] = {
    "low": 6.5,
    "moderate": 7.5,
    "high": 8.5,
}
_BUCKET_TO_PATTERN: dict[str, str] = {
    "upper_push": "push",
    "upper_pull": "pull",
    "lower": "legs",
    "core": "core",
}


def _derive_goal_tags(ex: ExerciseCandidate) -> list[str]:
    match = re.search(r"\d+", ex.default_reps or "")
    if not match or "m/" in (ex.default_reps or "").lower():
        return ["hypertrophy", "endurance"]
    reps = int(match.group(0))
    if reps <= 6:
        return ["strength"]
    if reps <= 12:
        return ["hypertrophy", "strength"]
    return ["endurance", "hypertrophy"]


def _candidate_to_aiml_item(ex: ExerciseCandidate) -> dict:
    return {
        "exercise_id": ex.code,
        "name": ex.name,
        "required_equipment": list(ex.equipment),
        "muscle_groups": [ex.muscle_group],
        "movement_pattern": _BUCKET_TO_PATTERN.get(ex.bucket, "core"),
        "difficulty": ex.experience_level.value,
        "goal_tags": _derive_goal_tags(ex),
        "contraindicated_tags": list(ex.contraindications),
    }


def _build_aiml_payload(
    request: Constraints,
    pool: EligiblePool,
    *,
    session_duration_min: int = 60,
    completed_exercise_ids: list[str] | None = None,
    adherence_rate: float | None = None,
) -> dict:
    payload = request.model_dump(mode="json")
    payload["goals"] = [payload["goals"]]
    payload["session_duration_min"] = session_duration_min
    payload["completed_exercise_ids"] = completed_exercise_ids or []
    payload["adherence_rate"] = adherence_rate
    payload["catalog"] = [_candidate_to_aiml_item(ex) for ex in pool.eligible]
    return payload


def _adapt_aiml_response(
    raw: object,
    request: Constraints,
    pool: EligiblePool,
) -> Recommendation | Abstention:
    if not isinstance(raw, dict):
        raise ValueError("AI/ML response must be a JSON object")
    status = raw.get("status")
    raw_flags = raw.get("safety_flags") or []
    if not isinstance(raw_flags, list):
        raise ValueError("safety_flags must be a list")

    formatted_flags: list[str] = []
    for flag in raw_flags:
        if isinstance(flag, dict):
            message = str(flag.get("message") or "").strip()
            if message:
                formatted_flags.append(message[:160])
        elif isinstance(flag, str) and flag.strip():
            formatted_flags.append(flag.strip()[:160])

    if status in {"ABSTENTION", "NO_SUITABLE_EXERCISES"}:
        missing = formatted_flags or [
            "No compatible verified exercises match the selected equipment and injury restrictions. Add equipment or create a manual draft."
        ]
        return Abstention(status="abstained", missing_information=missing[:20])

    if status != "SUCCESS":
        raise ValueError(f"Unsupported AI/ML status: {status!r}")

    draft = raw.get("draft_workout")
    if not isinstance(draft, dict) or not isinstance(draft.get("weekly_plan"), list):
        raise ValueError("AI/ML SUCCESS response missing draft_workout.weekly_plan")
    weekly_plan = draft["weekly_plan"]
    if len(weekly_plan) != request.days_per_week:
        raise ValueError(
            f"Expected {request.days_per_week} days in weekly_plan, got {len(weekly_plan)}"
        )

    def _to_prescription(item: dict) -> dict:
        if not isinstance(item, dict):
            raise ValueError("Exercise entry must be an object")
        intensity = str(item.get("intensity") or "").lower()
        if intensity not in _INTENSITY_TO_RPE:
            raise ValueError(f"Unsupported intensity: {intensity!r}")
        reps_val = item.get("reps")
        if isinstance(reps_val, bool) or not isinstance(reps_val, int) or reps_val <= 0:
            raise ValueError(f"Invalid reps value: {reps_val!r}")
        sets_val = item.get("sets")
        rest_val = item.get("rest_seconds")
        if isinstance(sets_val, bool) or not isinstance(sets_val, int) or sets_val <= 0:
            raise ValueError(f"Invalid sets value: {sets_val!r}")
        if isinstance(rest_val, bool) or not isinstance(rest_val, int) or rest_val < 0:
            raise ValueError(f"Invalid rest_seconds value: {rest_val!r}")
        return {
            "exercise_id": str(item["exercise_id"]),
            "sets": sets_val,
            "reps": str(reps_val),
            "rpe": _INTENSITY_TO_RPE[intensity],
            "rest_seconds": rest_val,
        }

    # Collect ranked AI/ML selections so empty trailing days can rotate safely when pool is small.
    scored_unique: dict[str, tuple[int, dict]] = {}
    parsed_raw_days: list[tuple[int, str, str, list[dict]]] = []
    for index, raw_day in enumerate(weekly_plan):
        if not isinstance(raw_day, dict) or not isinstance(raw_day.get("exercises"), list):
            raise ValueError("Each weekly_plan entry must contain an exercises list")
        day_str = str(raw_day.get("day") or f"Day {index + 1}")
        num_match = re.search(r"\d+", day_str)
        day_number = int(num_match.group(0)) if num_match else index + 1
        focus = str(raw_day.get("focus") or "Training").strip().title()[:160]
        label = f"{day_str} · {focus}"[:160]
        converted: list[dict] = []
        for ex_item in raw_day["exercises"]:
            rx = _to_prescription(ex_item)
            converted.append(rx)
            score = int(ex_item.get("score", 0)) if isinstance(ex_item.get("score"), (int, float)) else 0
            code = rx["exercise_id"]
            if code not in scored_unique or score > scored_unique[code][0]:
                scored_unique[code] = (score, rx)
        parsed_raw_days.append((day_number, label, focus, converted))

    if not scored_unique:
        return Abstention(
            status="abstained",
            missing_information=[
                "AI/ML service returned no exercises matching the selected constraints."
            ],
        )

    ranked_fallback = [
        rx for _, rx in sorted(scored_unique.values(), key=lambda pair: pair[0], reverse=True)
    ]
    rotated_any = False
    days: list[dict] = []
    for idx, (day_number, label, focus, converted) in enumerate(parsed_raw_days):
        if not converted:
            rotated_any = True
            take = min(len(ranked_fallback), 3)
            converted = [
                ranked_fallback[(idx + offset) % len(ranked_fallback)].copy()
                for offset in range(take)
            ]
        total_seconds = 8 * 60 + sum(
            rx["sets"] * (45 + rx["rest_seconds"]) for rx in converted
        )
        days.append(
            {
                "day_number": day_number,
                "day_label": label,
                "focus": focus,
                "estimated_minutes": min(300, max(15, round(total_seconds / 60))),
                "exercises": converted,
            }
        )

    safety_flags = list(formatted_flags)
    if rotated_any:
        safety_flags.append(
            "Limited eligible pool — AI/ML-selected exercises rotated across days; trainer review required"
        )
    adjustment = raw.get("adjustment_suggestion")
    if isinstance(adjustment, str) and adjustment.strip():
        safety_flags.append(adjustment.strip()[:160])
    if pool.skipped_unsafe_count:
        safety_flags.append(
            f"{pool.skipped_unsafe_count} exercise(s) skipped due to incomplete safety metadata"
        )
    safety_flags.append("Mandatory trainer review required before publishing to trainee")

    summary = raw.get("filtered_summary") if isinstance(raw.get("filtered_summary"), dict) else {}
    total_cat = summary.get("total_catalog", len(pool.eligible))
    after_eq = summary.get("after_equipment_filter", len(pool.eligible))
    after_res = summary.get("after_restriction_filter", len(pool.eligible))
    selected_count = sum(len(d["exercises"]) for d in days)
    rationale = (
        f"PS16 AI/ML engine (aiml_service) evaluated {total_cat} verified DB exercise(s) "
        f"({after_eq} after equipment filter, {after_res} after restriction filter) "
        f"and assembled {selected_count} exercise slot(s) across {request.days_per_week} day(s) "
        f"for {request.experience_level.value} {request.goals.value}. "
        f"Review sets, reps, RPE, and rest intervals before approving."
    )
    return Recommendation(
        status="success",
        rationale=rationale[:3000],
        safety_flags=safety_flags[:50],
        exclusions=pool.to_exclusions(),
        days=days,
    )


def recommend_aiml_service(
    request: Constraints,
    pool: EligiblePool,
) -> Recommendation | Abstention:
    """Invoke Samson's PS16 aiml_service HTTP endpoint and adapt its contract."""
    if not request.restriction_data_confirmed:
        raise HTTPException(
            409,
            "Please review and confirm injury restrictions before generating a workout draft.",
        )
    if not settings.ml_service_url:
        raise HTTPException(
            503,
            "ML_SERVICE_URL is not configured for aiml_service integration.",
        )
    payload = _build_aiml_payload(request, pool)
    try:
        response = httpx.post(settings.ml_service_url, json=payload, timeout=10)
        response.raise_for_status()
        raw = response.json()
        adapted = _adapt_aiml_response(raw, request, pool)
        selected_ids = (
            [ex.exercise_id for d in adapted.days for ex in d.exercises]
            if isinstance(adapted, Recommendation)
            else []
        )
        logger.info(
            "AI/ML service invocation succeeded (url=%s, trainee_id=%s, status=%s, summary=%s, selected_ids=%s)",
            settings.ml_service_url,
            request.trainee_id,
            raw.get("status") if isinstance(raw, dict) else None,
            raw.get("filtered_summary") if isinstance(raw, dict) else None,
            selected_ids,
        )
        return adapted
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "External AI/ML service (aiml_service) failed (url=%s, trainee_id=%s)",
            settings.ml_service_url,
            request.trainee_id,
        )
        raise HTTPException(
            503,
            "The recommendation service is temporarily unavailable. Please retry or create a manual draft.",
        ) from None


def recommend(request: Constraints) -> Recommendation | Abstention:
    """Invoke the configured external ML provider (strictly 7-field Constraints contract)."""
    payload = request.model_dump(mode="json")
    if not request.restriction_data_confirmed:
        raise HTTPException(
            409,
            "Please review and confirm injury restrictions before generating a workout draft.",
        )
    if settings.ml_mode == "disabled":
        raise HTTPException(
            503,
            "Automated workout recommendations are currently disabled. Create a manual draft or enable the rule-based generator.",
        )
    try:
        if settings.ml_mode == "api":
            if not settings.ml_service_url:
                raise ValueError("ML_SERVICE_URL is not configured")
            response = httpx.post(settings.ml_service_url, json=payload, timeout=10)
            response.raise_for_status()
            result = response.json()
        elif settings.ml_mode == "module":
            module, method = settings.ml_module.split(":")
            result = getattr(import_module(module), method)(payload)
        else:
            raise ValueError(f"Unsupported external ML mode: {settings.ml_mode}")
        return response_schema.validate_python(result)
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "External ML recommendation failed (mode=%s, trainee_id=%s)",
            settings.ml_mode,
            request.trainee_id,
        )
        raise HTTPException(
            503,
            "The recommendation service is temporarily unavailable. Please retry or create a manual draft.",
        ) from None


def generate_plan(
    request: Constraints,
    pool: EligiblePool,
    *,
    gender: str | None = None,
) -> tuple[Recommendation | Abstention, str]:
    """Run ML recommendation or the temporary rule-based engine behind one interface.

    Returns (recommendation_or_abstention, source_label).
    """
    if not request.restriction_data_confirmed:
        raise HTTPException(
            409,
            "Please review and confirm injury restrictions before generating a workout draft.",
        )

    # Rule-based modes (mock keeps "MOCK" in source label for development test compatibility).
    if settings.ml_mode in {"mock", "rule_based"}:
        if settings.ml_mode == "mock" and settings.production:
            raise HTTPException(
                503,
                "Development mock mode is disabled in production.",
            )
        source = (
            "RULE-BASED (DEV MOCK)"
            if settings.ml_mode == "mock"
            else "RULE-BASED"
        )
        # If selected gym equipment is completely out of service, return 409 clearly.
        if not pool.eligible and pool.unavailable_selected:
            gear_list = ", ".join(
                g.replace("_", " ") for g in pool.unavailable_selected
            )
            logger.warning(
                "Generation blocked: selected equipment out of service trainee=%s equipment=%s",
                request.trainee_id,
                pool.unavailable_selected,
            )
            raise HTTPException(
                409,
                f"Selected equipment ({gear_list}) is currently out of service in the gym. Update the equipment selection or contact an admin.",
            )
        engine = RuleBasedGenerator(source=source)
        return engine.generate(request, pool, gender=gender), source

    if settings.ml_mode == "disabled":
        raise HTTPException(
            503,
            "Automated workout recommendations are currently disabled. Create a manual draft or enable the rule-based generator.",
        )

    try:
        if settings.ml_mode == "api" and settings.ml_adapter == "aiml_service":
            if not pool.eligible and pool.unavailable_selected:
                gear_list = ", ".join(
                    g.replace("_", " ") for g in pool.unavailable_selected
                )
                logger.warning(
                    "Generation blocked: selected equipment out of service trainee=%s equipment=%s",
                    request.trainee_id,
                    pool.unavailable_selected,
                )
                raise HTTPException(
                    409,
                    f"Selected equipment ({gear_list}) is currently out of service in the gym. Update the equipment selection or contact an admin.",
                )
            return recommend_aiml_service(request, pool), "ML"
        return recommend(request), "ML"
    except HTTPException as exc:
        if exc.status_code == 503 and settings.ml_fallback_to_rules:
            logger.warning(
                "ML unavailable for trainee=%s; falling back to RuleBasedGenerator",
                request.trainee_id,
            )
            fallback_source = "RULE-BASED (ML Fallback)"
            engine = RuleBasedGenerator(
                source=fallback_source,
                extra_flags=[
                    "ML service unavailable — generated using rule-based fallback"
                ],
            )
            return engine.generate(request, pool, gender=gender), fallback_source
        raise
