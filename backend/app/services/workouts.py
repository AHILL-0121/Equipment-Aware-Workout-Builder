import logging

from fastapi import HTTPException
from sqlalchemy import select

from app.db.base import now
from app.models import Exercise, Item, Plan, Review, Version
from app.repositories.access import audit, latest
from app.schemas import Day, Level, Schedule
from app.services.workout_generator import normalize_equipment_set

logger = logging.getLogger(__name__)


def version_name(v):
    return f"v{v.version_number}"


def view(db, t, v):
    if not v:
        return None
    return {
        "id": v.plan_id,
        "version_id": v.id,
        "trainee_id": t.trainee_id,
        "version": version_name(v),
        "status": v.status,
        "created_at": v.created_at,
        "approved_at": v.approved_at,
        "approved_by": v.approver.name if v.approved_by else None,
        "revision_reason": v.revision_reason,
        "ai_rationale": v.rationale,
        "source": v.source,
        "safety_flags": v.safety_flags,
        "exclusions": v.exclusions,
        "days": v.days,
        "pause_reason": v.pause_reason,
    }


def validate(db, t, days):
    if not t.restriction_data_confirmed:
        raise HTTPException(
            409,
            "Please review and confirm injury restrictions before creating or approving a workout plan.",
        )
    if [d.day_number for d in days] != list(range(1, t.days_per_week + 1)):
        raise HTTPException(
            422,
            f"Schedule must include consecutive days from 1 to {t.days_per_week} matching the trainee's weekly frequency.",
        )
    codes = {i.exercise_id for d in days for i in d.exercises}
    catalogue = {
        ex.code: ex
        for ex in db.scalars(
            select(Exercise).where(Exercise.code.in_(codes), Exercise.is_verified)
        )
    }
    levels = list(Level)
    selected_equipment = normalize_equipment_set(t.available_equipment)
    for code in codes:
        ex = catalogue.get(code)
        if not ex:
            logger.warning("Validation failed: unknown/unverified exercise code=%s trainee=%s", code, t.trainee_id)
            raise HTTPException(
                422,
                "One or more exercises in this workout are no longer verified in the catalogue. Please reload and pick verified exercises.",
            )
        if not isinstance(ex.contraindications, list):
            logger.warning("Validation failed: invalid contraindications metadata code=%s", code)
            raise HTTPException(
                409,
                f"{ex.name} has incomplete safety metadata and cannot be automatically classified as safe. Please choose another exercise.",
            )
        conflicts = sorted(set(t.restrictions).intersection(ex.contraindications))
        if levels.index(ex.experience_level) > levels.index(t.experience_level) or conflicts:
            detail = (
                f"conflicts with reported restriction(s): {', '.join(c.replace('_', ' ') for c in conflicts)}"
                if conflicts
                else f"exceeds the trainee's {t.experience_level} experience level"
            )
            logger.warning(
                "Validation failed: constraint conflict code=%s trainee=%s conflicts=%s level=%s",
                code,
                t.trainee_id,
                conflicts,
                ex.experience_level,
            )
            raise HTTPException(
                409,
                f"{ex.name} {detail}. Please replace it with a safe alternative.",
            )
        if not ex.equipment:
            logger.warning("Validation failed: missing equipment mapping code=%s", code)
            raise HTTPException(
                409,
                f"{ex.name} has an invalid equipment mapping. Please contact an admin to update the exercise catalogue.",
            )
        missing_for_trainee = sorted(
            gear.name.replace("_", " ")
            for gear in ex.equipment
            if gear.name.lower() not in selected_equipment
        )
        out_of_service = sorted(
            gear.name.replace("_", " ") for gear in ex.equipment if not gear.is_available
        )
        if out_of_service:
            logger.warning(
                "Validation failed: out-of-service equipment code=%s trainee=%s gear=%s",
                code,
                t.trainee_id,
                out_of_service,
            )
            raise HTTPException(
                409,
                f"{ex.name} requires equipment ({', '.join(out_of_service)}) that is currently out of service. Please review the equipment selection.",
            )
        if missing_for_trainee:
            logger.warning(
                "Validation failed: equipment not selected code=%s trainee=%s missing=%s",
                code,
                t.trainee_id,
                missing_for_trainee,
            )
            raise HTTPException(
                409,
                "This exercise requires equipment that is not available for the selected trainee. Please review the equipment selection.",
            )
    return catalogue


def prescriptions(v):
    # Rebuild the editable fields from the frozen, server-enriched schedule.
    return [
        Day.model_validate(
            {
                **day,
                "exercises": [
                    {
                        k: item[k]
                        for k in ("exercise_id", "sets", "reps", "rpe", "rest_seconds")
                    }
                    for item in day["exercises"]
                ],
            }
        )
        for day in v.days
    ]


def draft(db, actor, t, schedule, source, reason=None):
    catalogue = validate(db, t, schedule.days)
    plan = db.scalar(select(Plan).where(Plan.trainee_id == t.id).with_for_update())
    if not plan:
        plan = Plan(trainee_id=t.id, trainer_id=t.assigned_trainer_id)
        db.add(plan)
        db.flush()
    prev = latest(db, plan)
    if prev and prev.status == "DRAFT":
        prev.status = "SUPERSEDED"
        db.flush()
    v = Version(
        plan_id=plan.id,
        version_number=prev.version_number + 1 if prev else 1,
        status="DRAFT",
        source=source,
        rationale=schedule.rationale,
        safety_flags=schedule.safety_flags,
        exclusions=[e.model_dump() for e in schedule.exclusions],
        days=[],
        revision_reason=reason,
    )
    db.add(v)
    db.flush()
    frozen = []
    for day in schedule.days:
        entries = []
        for index, item in enumerate(day.exercises):
            ex = catalogue[item.exercise_id]
            equipment = [e.name for e in ex.equipment]
            snapshot = dict(
                **item.model_dump(),
                id=f"{day.day_number}-{index}",
                name=ex.name,
                muscle_group=ex.muscle_group,
                equipment=equipment[0],
                equipment_types=equipment,
                safety_tag="verified_safe",
                safety_note=ex.details["coaching_cue"],
                safe_alternative_name="Request trainer review before substituting",
                safe_alternative_equipment=equipment[0],
            )
            entries.append(snapshot)
            db.add(
                Item(
                    plan_version_id=v.id,
                    day_number=day.day_number,
                    position=index,
                    exercise_id=ex.id,
                    snapshot=snapshot,
                    sets=item.sets,
                    reps=item.reps,
                    intensity_rpe=item.rpe,
                    rest_seconds=item.rest_seconds,
                )
            )
        label = (
            day.day_label if day.day_label != "Training" else f"Day {day.day_number}"
        )
        frozen.append({**day.model_dump(), "day_label": label, "exercises": entries})
    v.days = frozen
    audit(
        db,
        actor,
        "PLAN_GENERATED",
        "plan",
        plan.id,
        f"{source} draft for {t.trainee_id}",
        version_name(v),
    )
    return view(db, t, v)


def target(db, plan, version_id, allow_active=False):
    v = db.get(Version, version_id)
    if (
        not v
        or v.plan_id != plan.id
        or not (
            v.status == "DRAFT" or (allow_active and plan.active_version_id == v.id)
        )
    ):
        raise HTTPException(409, "Version changed. Reload the plan before reviewing.")
    return v


def revise(db, actor, t, v, days, reason=None):
    edited = Schedule(
        days=days,
        rationale=v.rationale,
        safety_flags=v.safety_flags,
        exclusions=v.exclusions,
    )
    return draft(db, actor, t, edited, v.source, reason or v.revision_reason)


def review(db, actor, plan, t, body, decision):
    v = target(db, plan, body.version_id, decision == "REVISION_REQUESTED")
    if decision != "PLAN_APPROVED" and not body.reason:
        raise HTTPException(422, "A review reason is required")
    db.add(
        Review(
            version_id=v.id, reviewer_id=actor.id, decision=decision, reason=body.reason
        )
    )
    audit(
        db,
        actor,
        decision,
        "plan",
        plan.id,
        body.reason or f"Approved for {t.trainee_id}",
        version_name(v),
    )
    if decision == "PLAN_APPROVED":
        current = validate(db, t, prescriptions(v))
        for day in v.days:
            for entry in day["exercises"]:
                ex = current[entry["exercise_id"]]
                if (
                    entry["equipment_types"] != [e.name for e in ex.equipment]
                    or entry["name"] != ex.name
                ):
                    raise HTTPException(409, "Catalogue changed. Create a fresh draft.")
        if plan.active_version_id:
            old = db.get(Version, plan.active_version_id)
            old.status = "RETIRED"
            old.ended_at = old.ended_at or now()
            db.flush()
        v.status = "ACTIVE"
        v.approved_at = now()
        v.approved_by = actor.id
        plan.active_version_id = v.id
    elif decision == "REJECTED":
        v.status = "REJECTED"
        v.revision_reason = body.reason
    else:
        if v.status == "DRAFT":
            v.status = "REVISION_REQUESTED"
            v.revision_reason = body.reason
            db.flush()
        return revise(db, actor, t, v, prescriptions(v), body.reason)
    return view(db, t, v)
