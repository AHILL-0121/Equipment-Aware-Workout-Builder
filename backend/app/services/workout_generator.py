"""Modular workout draft generation pipeline with safe equipment/injury filtering.

Workflow:
    Trainer Preferences (Constraints)
      -> Equipment Normalization & Live DB Filtering
      -> Fail-Closed Injury Restriction Filtering
      -> Eligible Exercise Pool
      -> ML Recommendation or Temporary Rule-Based Generator (common interface)
      -> Final Backend Validation (workouts.validate)
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models import Equipment, Exercise
from app.schemas import (
    Abstention,
    Constraints,
    Exclusion,
    Goal,
    Level,
    Recommendation,
    Restriction,
)

logger = logging.getLogger(__name__)

_LEVELS = list(Level)
_VALID_RESTRICTIONS = {r.value for r in Restriction}

_EQUIPMENT_ALIASES: dict[str, str] = {
    "body weight": "bodyweight",
    "bodyweight only": "bodyweight",
    "bw": "bodyweight",
    "dumbbells": "dumbbell",
    "db": "dumbbell",
    "barbells": "barbell",
    "bb": "barbell",
    "benches": "bench",
    "flat bench": "bench",
    "incline bench": "bench",
    "cable": "cable_machine",
    "cables": "cable_machine",
    "leg press": "leg_press_machine",
    "kettlebells": "kettlebell",
    "kb": "kettlebell",
    "band": "resistance_band",
    "bands": "resistance_band",
    "resistance bands": "resistance_band",
}

_PRESCRIPTION_MATRIX: dict[Goal, dict[Level, tuple[int, str, float, int]]] = {
    Goal.strength: {
        Level.beginner: (3, "6-8", 7.0, 120),
        Level.intermediate: (4, "5-7", 8.0, 150),
        Level.advanced: (4, "4-6", 8.5, 180),
    },
    Goal.hypertrophy: {
        Level.beginner: (3, "10-12", 7.0, 75),
        Level.intermediate: (4, "8-12", 8.0, 90),
        Level.advanced: (4, "8-12", 8.5, 90),
    },
    Goal.endurance: {
        Level.beginner: (2, "15-20", 6.5, 45),
        Level.intermediate: (3, "15-20", 7.0, 45),
        Level.advanced: (3, "18-20", 7.5, 45),
    },
}

_TARGET_EXERCISES_PER_DAY: dict[Level, int] = {
    Level.beginner: 4,
    Level.intermediate: 5,
    Level.advanced: 6,
}

_SPLIT_TEMPLATES: dict[int, list[tuple[str, str, tuple[str, ...]]]] = {
    1: [("Full Body", "Balanced Full Body", ("lower", "upper_pull", "upper_push", "core"))],
    2: [
        ("Day 1 · Full Body A", "Posterior & Push", ("lower", "upper_push", "upper_pull", "core")),
        ("Day 2 · Full Body B", "Pull, Core & Stability", ("upper_pull", "lower", "core", "upper_push")),
    ],
    3: [
        ("Day 1 · Full Body A", "Foundation & Glutes", ("lower", "upper_pull", "upper_push", "core")),
        ("Day 2 · Full Body B", "Upper Balance & Core", ("upper_push", "upper_pull", "core", "lower")),
        ("Day 3 · Full Body C", "Posterior & Conditioning", ("lower", "core", "upper_pull", "upper_push")),
    ],
    4: [
        ("Day 1 · Lower A", "Lower Body & Core", ("lower", "core", "upper_pull", "upper_push")),
        ("Day 2 · Upper A", "Upper Push & Pull", ("upper_push", "upper_pull", "core", "lower")),
        ("Day 3 · Lower B", "Glutes & Posterior", ("lower", "core", "upper_push", "upper_pull")),
        ("Day 4 · Upper B", "Upper Pull & Stability", ("upper_pull", "upper_push", "core", "lower")),
    ],
}


def normalize_equipment_name(value: str) -> str:
    """Normalize equipment identifiers/labels consistently across layers."""
    cleaned = " ".join(str(value).strip().lower().replace("-", "_").split())
    if cleaned in _EQUIPMENT_ALIASES:
        return _EQUIPMENT_ALIASES[cleaned]
    underscored = cleaned.replace(" ", "_")
    return _EQUIPMENT_ALIASES.get(underscored, underscored)


def normalize_equipment_set(values: list[str] | set[str] | tuple[str, ...]) -> set[str]:
    return {normalize_equipment_name(v) for v in values if str(v).strip()}


def _classify_movement_bucket(muscle_group: str, movement_pattern: str) -> str:
    text = f"{muscle_group} {movement_pattern}".lower()
    if any(k in text for k in ("core", "abdom", "oblique", "anti-extension", "carry", "stability")):
        return "core"
    if any(k in text for k in ("quad", "glute", "hamstring", "hip", "knee", "leg", "lower", "vmo")):
        return "lower"
    if any(k in text for k in ("pull", "row", "lat", "rhomboid", "rear delt", "bicep", "scapular", "curl")):
        return "upper_pull"
    if any(k in text for k in ("push", "press", "pec", "chest", "deltoid", "tricep", "shoulder", "elbow extension")):
        return "upper_push"
    return "core"


@dataclass(frozen=True)
class ExerciseCandidate:
    code: str
    name: str
    muscle_group: str
    movement_pattern: str
    experience_level: Level
    equipment: tuple[str, ...]
    contraindications: tuple[str, ...]
    bucket: str
    default_sets: int
    default_reps: str
    default_rpe: float
    default_rest_seconds: int


@dataclass
class EligiblePool:
    eligible: list[ExerciseCandidate] = field(default_factory=list)
    raw_exclusions: list[dict[str, str]] = field(default_factory=list)
    unavailable_selected: list[str] = field(default_factory=list)
    skipped_unsafe_count: int = 0
    total_verified_count: int = 0

    def to_exclusions(self) -> list[Exclusion]:
        replacement = (
            self.eligible[0].name
            if self.eligible
            else "No safe substitute available"
        )
        return [
            Exclusion(
                exercise_name=item["exercise_name"][:160],
                reason_type=item["reason_type"],  # type: ignore[arg-type]
                triggered_by=item["triggered_by"][:160],
                replacement_used=(item.get("replacement_used") or replacement)[:160],
            )
            for item in self.raw_exclusions[:100]
        ]


class WorkoutGenerator(Protocol):
    """Common interface for both rule-based and future AI/ML generators."""

    source: str

    def generate(
        self,
        request: Constraints,
        pool: EligiblePool,
        *,
        gender: str | None = None,
    ) -> Recommendation | Abstention: ...


def build_eligible_pool(db, request: Constraints) -> EligiblePool:
    """Filter live verified DB exercises using strict equipment and fail-closed safety rules."""
    selected_equipment = normalize_equipment_set(request.available_equipment)
    if not selected_equipment:
        return EligiblePool()

    equipment_rows = db.execute(select(Equipment.name, Equipment.is_available)).all()
    availability_map = {
        normalize_equipment_name(name): bool(is_available)
        for name, is_available in equipment_rows
    }
    unavailable_selected = sorted(
        gear
        for gear in selected_equipment
        if gear in availability_map and not availability_map[gear]
    )

    exercises = (
        db.scalars(
            select(Exercise)
            .options(selectinload(Exercise.equipment))
            .where(Exercise.is_verified.is_(True))
            .order_by(Exercise.code)
        )
        .unique()
        .all()
    )

    max_level_idx = _LEVELS.index(request.experience_level)
    restrictions = {r.value for r in request.restrictions}
    pool = EligiblePool(
        unavailable_selected=unavailable_selected,
        total_verified_count=len(exercises),
    )

    for ex in exercises:
        # Fail-closed: missing or malformed safety metadata is never treated as safe.
        if not isinstance(ex.contraindications, list) or any(
            not isinstance(c, str) for c in ex.contraindications
        ):
            logger.warning(
                "Skipping exercise %s due to missing/invalid contraindication metadata",
                ex.code,
            )
            pool.skipped_unsafe_count += 1
            continue

        if ex.experience_level not in {lv.value for lv in _LEVELS}:
            logger.warning(
                "Skipping exercise %s due to invalid experience_level=%r",
                ex.code,
                ex.experience_level,
            )
            pool.skipped_unsafe_count += 1
            continue

        req_equipment = [normalize_equipment_name(g.name) for g in ex.equipment if g.name]
        if not req_equipment:
            logger.warning(
                "Skipping exercise %s due to missing equipment mapping", ex.code
            )
            pool.skipped_unsafe_count += 1
            continue

        # Exclude exercises above trainee experience level.
        if _LEVELS.index(Level(ex.experience_level)) > max_level_idx:
            continue

        ex_contras = {c.strip().lower() for c in ex.contraindications}
        unknown_contras = ex_contras - _VALID_RESTRICTIONS
        if unknown_contras:
            logger.warning(
                "Skipping exercise %s due to unrecognized contraindication labels: %s",
                ex.code,
                sorted(unknown_contras),
            )
            pool.skipped_unsafe_count += 1
            continue

        # Injury restriction check (strict exclusion before workout generation).
        restriction_hits = sorted(restrictions.intersection(ex_contras))
        if restriction_hits:
            pool.raw_exclusions.append(
                {
                    "exercise_name": ex.name,
                    "reason_type": "restriction",
                    "triggered_by": ", ".join(restriction_hits),
                }
            )
            continue

        # Multi-equipment check: ALL required pieces must be selected AND operational.
        missing_from_selection = sorted(set(req_equipment) - selected_equipment)
        out_of_service = sorted(
            g for g in set(req_equipment) if not availability_map.get(g, False)
        )
        if missing_from_selection or out_of_service:
            reasons = [
                *(m for m in missing_from_selection),
                *(
                    f"{g} (out of service)"
                    for g in out_of_service
                    if g not in missing_from_selection
                ),
            ]
            pool.raw_exclusions.append(
                {
                    "exercise_name": ex.name,
                    "reason_type": "equipment",
                    "triggered_by": ", ".join(reasons),
                }
            )
            continue

        details = ex.details if isinstance(ex.details, dict) else {}
        movement_pattern = str(details.get("movement_pattern") or "General")
        pool.eligible.append(
            ExerciseCandidate(
                code=ex.code,
                name=ex.name,
                muscle_group=ex.muscle_group,
                movement_pattern=movement_pattern,
                experience_level=Level(ex.experience_level),
                equipment=tuple(sorted(set(req_equipment))),
                contraindications=tuple(sorted(ex_contras)),
                bucket=_classify_movement_bucket(ex.muscle_group, movement_pattern),
                default_sets=max(1, int(details.get("default_sets", 3))),
                default_reps=str(details.get("default_reps") or "8-12"),
                default_rpe=float(details.get("default_rpe", 7.0)),
                default_rest_seconds=max(30, int(details.get("default_rest_seconds", 60))),
            )
        )

    return pool


def _split_for_days(days_per_week: int) -> list[tuple[str, str, tuple[str, ...]]]:
    if days_per_week in _SPLIT_TEMPLATES:
        return _SPLIT_TEMPLATES[days_per_week]
    cycle = [
        ("Lower & Glutes", ("lower", "core", "upper_pull", "upper_push")),
        ("Upper Push", ("upper_push", "core", "upper_pull", "lower")),
        ("Upper Pull", ("upper_pull", "core", "upper_push", "lower")),
        ("Core & Stability", ("core", "lower", "upper_pull", "upper_push")),
    ]
    return [
        (f"Day {i + 1} · {cycle[i % len(cycle)][0]}", cycle[i % len(cycle)][0], cycle[i % len(cycle)][1])
        for i in range(days_per_week)
    ]


def _order_candidates(
    candidates: list[ExerciseCandidate],
    preferred_buckets: tuple[str, ...],
    day_index: int,
    gender: str | None,
    goals: Goal,
) -> list[ExerciseCandidate]:
    """Order eligible exercises for balanced muscle-group distribution and rotation."""
    bucket_rank = {b: idx for idx, b in enumerate(preferred_buckets)}

    def sort_key(item: tuple[int, ExerciseCandidate]):
        idx, ex = item
        # Subtle female hypertrophy/endurance glute/posterior preference without hardcoding IDs.
        posterior_bonus = (
            -0.5
            if gender == "female"
            and goals in {Goal.hypertrophy, Goal.endurance}
            and any(k in ex.muscle_group.lower() for k in ("glute", "hamstring"))
            else 0.0
        )
        # Rotate starting offset per day so multi-day schedules vary movement order.
        rotated_idx = (idx - day_index) % max(len(candidates), 1)
        return (
            bucket_rank.get(ex.bucket, len(preferred_buckets)) + posterior_bonus,
            rotated_idx,
            ex.code,
        )

    return [ex for _, ex in sorted(enumerate(candidates), key=sort_key)]


def _prescribe(
    ex: ExerciseCandidate,
    goals: Goal,
    experience_level: Level,
    gender: str | None,
) -> dict:
    sets, reps, rpe, rest = _PRESCRIPTION_MATRIX[goals][experience_level]
    # Keep prescribed RPE realistic for bodyweight/beginner stability work.
    if ex.equipment == ("bodyweight",) and goals == Goal.strength:
        reps = "10-15"
        rest = max(60, rest - 30)
    # Slightly shorter recovery between accessory/hypertrophy sets for female trainees when safe.
    if gender == "female" and goals in {Goal.hypertrophy, Goal.endurance} and ex.bucket in {"core", "lower"}:
        rest = max(45, rest - 15)
    # Clamp RPE conservatively for beginners returning with injury restrictions.
    if experience_level == Level.beginner:
        rpe = min(rpe, 7.5)
    # Preserve unilateral rep formatting (e.g., "8-10/side" or "30m/side") from catalogue metadata.
    if "/side" in ex.default_reps.lower():
        reps = ex.default_reps
    return {
        "exercise_id": ex.code,
        "sets": int(sets),
        "reps": reps,
        "rpe": float(round(rpe, 1)),
        "rest_seconds": int(rest),
    }


class RuleBasedGenerator:
    """Temporary deterministic rule-based workout generator using live DB exercises."""

    def __init__(self, source: str = "RULE-BASED", extra_flags: list[str] | None = None):
        self.source = source
        self.extra_flags = extra_flags or []

    def generate(
        self,
        request: Constraints,
        pool: EligiblePool,
        *,
        gender: str | None = None,
    ) -> Recommendation | Abstention:
        if not pool.eligible:
            if pool.unavailable_selected:
                gear_list = ", ".join(g.replace("_", " ") for g in pool.unavailable_selected)
                return Abstention(
                    status="abstained",
                    missing_information=[
                        f"Selected equipment ({gear_list}) is currently out of service. Update equipment selection or restore stations."
                    ],
                )
            return Abstention(
                status="abstained",
                missing_information=[
                    "No compatible verified exercises match the selected equipment and injury restrictions. Add equipment or create a manual draft."
                ],
            )

        target_per_day = min(
            _TARGET_EXERCISES_PER_DAY[request.experience_level],
            len(pool.eligible),
        )
        split = _split_for_days(request.days_per_week)

        days = []
        for day_idx, (label, focus, preferred_buckets) in enumerate(split):
            ordered = _order_candidates(
                pool.eligible, preferred_buckets, day_idx, gender, request.goals
            )
            chosen = ordered[:target_per_day]
            # Guarantee no duplicate movement codes within the same day.
            seen: set[str] = set()
            prescriptions = []
            total_seconds = 8 * 60  # warm-up allowance
            for ex in chosen:
                if ex.code in seen:
                    continue
                seen.add(ex.code)
                rx = _prescribe(ex, request.goals, request.experience_level, gender)
                prescriptions.append(rx)
                total_seconds += rx["sets"] * (45 + rx["rest_seconds"])

            estimated_minutes = min(120, max(15, round(total_seconds / 60)))
            days.append(
                {
                    "day_number": day_idx + 1,
                    "day_label": label[:160],
                    "focus": focus[:160],
                    "estimated_minutes": int(estimated_minutes),
                    "exercises": prescriptions,
                }
            )

        safety_flags = [
            "Generated with temporary rule-based engine (not AI/ML inference)",
            "Mandatory trainer review required before publishing to trainee",
            *self.extra_flags,
        ]
        if request.restrictions:
            names = ", ".join(r.value.replace("_", " ") for r in request.restrictions)
            safety_flags.append(f"Filtered contraindications for: {names}"[:160])
        if len(pool.eligible) < 4:
            safety_flags.append(
                f"Limited eligible pool ({len(pool.eligible)} compatible exercises) — consider adding equipment for variety"
            )
        if request.days_per_week >= 5:
            safety_flags.append(
                "High weekly frequency (5+ days) — manage volume and monitor fatigue/recovery"
            )
        if pool.skipped_unsafe_count:
            safety_flags.append(
                f"{pool.skipped_unsafe_count} exercise(s) skipped due to incomplete safety metadata"
            )

        equip_summary = ", ".join(
            g.value.replace("_", " ") for g in request.available_equipment
        )
        restriction_summary = (
            ", ".join(r.value.replace("_", " ") for r in request.restrictions)
            if request.restrictions
            else "none reported"
        )
        gender_note = (
            f" Profile context ({gender}) applied to recovery and posterior-chain balance."
            if gender
            else ""
        )
        rationale = (
            f"Rule-based {request.experience_level.value} {request.goals.value} draft "
            f"({request.days_per_week} day(s)/week) built from {len(pool.eligible)} of "
            f"{pool.total_verified_count} verified DB exercises matching [{equip_summary}] "
            f"with restrictions [{restriction_summary}] excluded before scheduling.{gender_note} "
            f"Review sets, reps, RPE, and rest intervals before approving."
        )

        return Recommendation(
            status="success",
            rationale=rationale[:3000],
            safety_flags=safety_flags[:50],
            exclusions=pool.to_exclusions(),
            days=days,
        )
