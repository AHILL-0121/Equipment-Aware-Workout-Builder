from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request
from sqlalchemy import select, text
from sqlalchemy.orm import joinedload

from app.core.dependencies import DB, Coach, authenticated
from app.core.security import claims
from app.models import Plan, User, Version
from app.repositories.access import latest, owned_plan, trainee
from app.schemas import Abstention, Constraints, Decision, Edit, Manual
from app.services import ml_service
from app.services import workouts as svc
from app.services.accounts import constraints
from app.services.workout_generator import build_eligible_pool

router = APIRouter(prefix="/workouts", tags=["Trainer review"])


@router.get("/eligible-exercises")
def eligible_exercises(trainee_id: str, db: DB, actor: Coach):
    """Return compatible exercises and exclusion counts for a trainee's saved constraints."""
    t = trainee(db, actor, trainee_id)
    pool = build_eligible_pool(db, constraints(t))
    return {
        "trainee_id": t.trainee_id,
        "restriction_data_confirmed": t.restriction_data_confirmed,
        "eligible_count": len(pool.eligible),
        "total_verified_count": pool.total_verified_count,
        "unavailable_selected": pool.unavailable_selected,
        "skipped_unsafe_count": pool.skipped_unsafe_count,
        "exercises": [
            {
                "id": ex.code,
                "name": ex.name,
                "muscle_group": ex.muscle_group,
                "movement_pattern": ex.movement_pattern,
                "experience_level": ex.experience_level.value,
                "equipment": list(ex.equipment),
            }
            for ex in pool.eligible
        ],
        "exclusions": [e.model_dump() for e in pool.to_exclusions()],
    }


@router.post("/generate")
def generate(body: Constraints, db: DB, actor: Coach, request: Request):
    t = trainee(db, actor, body.trainee_id)
    if constraints(t) != body or not body.restriction_data_confirmed:
        raise HTTPException(
            409,
            "Please save and confirm the trainee's current preferences and restrictions first.",
        )
    expected = t.updated_at
    gender = t.user.gender if t.user else None
    pool = build_eligible_pool(db, body)
    # A late recommendation must not overwrite another trainer action.

    def head():
        plan = db.scalar(select(Plan).where(Plan.trainee_id == t.id))
        if plan:
            version = latest(db, plan)
            return version.id, version.status

    previous = head()
    result, source = ml_service.generate_plan(body, pool, gender=gender)
    if isinstance(result, Abstention):
        return result
    # Never wait on the external service under the gym write lock.
    db.execute(text("select pg_advisory_xact_lock(160061)"))
    db.expire_all()
    actor = authenticated(db, *claims(request.cookies.get("access"), "access"))
    if head() != previous:
        raise HTTPException(409, "Plan changed during generation. Retry.")
    t = trainee(db, actor, body.trainee_id)
    if not actor.is_active or expected != t.updated_at or constraints(t) != body:
        raise HTTPException(409, "Profile changed during generation. Retry.")
    return svc.draft(db, actor, t, result, source)


@router.post("/manual-draft")
def manual(body: Manual, db: DB, actor: Coach):
    return svc.draft(
        db, actor, trainee(db, actor, body.trainee_id), body.schedule, "Manual"
    )


@router.get("/{plan_id}")
def get(plan_id: UUID, db: DB, actor: Coach):
    plan, t = owned_plan(db, actor, plan_id)
    return svc.view(db, t, latest(db, plan))


@router.get("/{plan_id}/versions")
def versions(
    plan_id: UUID,
    db: DB,
    actor: Coach,
    offset: int = Query(0, ge=0),
    limit: int | None = Query(None, ge=1, le=100),
):
    plan, t = owned_plan(db, actor, plan_id)
    return [
        svc.view(db, t, v)
        for v in db.scalars(
            select(Version)
            .options(joinedload(Version.approver).load_only(User.name))
            .where(Version.plan_id == plan.id)
            .order_by(Version.version_number.desc())
            .offset(offset)
            .limit(limit)
        )
    ]


@router.patch("/{plan_id}/draft")
def edit(plan_id: UUID, body: Edit, db: DB, actor: Coach):
    plan, t = owned_plan(db, actor, plan_id)
    return svc.revise(db, actor, t, svc.target(db, plan, body.version_id), body.days)


@router.post("/{plan_id}/approve")
def approve(plan_id: UUID, body: Decision, db: DB, actor: Coach):
    return svc.review(db, actor, *owned_plan(db, actor, plan_id), body, "PLAN_APPROVED")


@router.post("/{plan_id}/reject")
def reject(plan_id: UUID, body: Decision, db: DB, actor: Coach):
    return svc.review(db, actor, *owned_plan(db, actor, plan_id), body, "REJECTED")


@router.post("/{plan_id}/revise")
def revise(plan_id: UUID, body: Decision, db: DB, actor: Coach):
    return svc.review(
        db, actor, *owned_plan(db, actor, plan_id), body, "REVISION_REQUESTED"
    )
