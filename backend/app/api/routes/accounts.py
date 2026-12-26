from typing import Literal

from fastapi import APIRouter, Query
from sqlalchemy import Integer, func, or_, select
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.orm import aliased, contains_eager, defer, joinedload

from app.core.dependencies import DB, Admin, Coach, Member
from app.models import Trainee, Trainer, User
from app.repositories.access import trainee, trainer, visible_trainees
from app.schemas import AccountPatch, Assignment, NewTrainee, NewTrainer, ProfilePatch
from app.services import accounts as svc

router = APIRouter(tags=["Accounts"])


@router.get("/admin/users")
def users(actor: Admin, db: DB):
    return [
        svc.info(u)
        for u in db.scalars(
            select(User)
            .options(defer(User.password_hash))
            .where(User.deleted_at.is_(None))
            .order_by(User.code)
        )
    ]


@router.post("/admin/users", status_code=201)
def create(body: NewTrainer | NewTrainee, actor: Admin, db: DB):
    return svc.create(db, actor, body)


@router.get("/admin/users/{code}")
def get_user(code: str, actor: Admin, db: DB):
    return svc.details(db, svc.account(db, code))


@router.patch("/admin/users/{code}")
def change(code: str, body: AccountPatch, actor: Admin, db: DB):
    return svc.change(db, actor, svc.account(db, code), body)


@router.delete("/admin/users/{code}")
def delete_account(code: str, actor: Admin, db: DB, reassign_to: str | None = None):
    return svc.change(
        db,
        actor,
        svc.account(db, code),
        AccountPatch(is_active=False, reassign_to=reassign_to),
        delete=True,
    )


@router.get("/admin/trainers")
def coaches(actor: Admin, db: DB):
    return [
        svc.trainer_info(t)
        for t in db.scalars(
            select(Trainer)
            .join(User)
            .where(User.is_active)
            .options(contains_eager(Trainer.user).defer(User.password_hash))
        )
    ]


@router.post("/admin/assign-trainer")
def assign(body: Assignment, actor: Admin, db: DB):
    t = trainee(db, actor, body.trainee_id)
    svc.assign(db, actor, t, trainer(db, body.trainer_id))
    return svc.member_info(db, t)


@router.get("/admin/trainees")
def members(actor: Admin, db: DB):
    return [svc.member_info(db, t) for t in db.scalars(visible_trainees(actor))]


@router.get("/trainer/trainees")
def assigned(actor: Coach, db: DB):
    return [svc.member_info(db, t) for t in db.scalars(visible_trainees(actor))]


@router.get("/trainer/trainees/{code}")
def get_member(code: str, actor: Coach, db: DB):
    return svc.member_info(db, trainee(db, actor, code))


@router.patch("/trainer/trainees/{code}")
def update_member(code: str, body: ProfilePatch, actor: Coach, db: DB):
    return svc.update_profile(db, actor, trainee(db, actor, code), body)


@router.get("/trainee/profile")
def profile(actor: Member, db: DB):
    return svc.member_info(db, trainee(db, actor, actor.code))


@router.patch("/trainee/profile")
def update_own(body: ProfilePatch, actor: Member, db: DB):
    return svc.update_profile(db, actor, trainee(db, actor, actor.code), body)


@router.get("/admin/roster")
def roster(
    actor: Admin,
    db: DB,
    q: str = Query("", max_length=160),
    role: Literal["trainer", "trainee"] | None = None,
    status: Literal["active", "inactive"] | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(10, ge=1, le=100),
    include_choices: bool = False,
):
    # Count assignments including temporarily inactive members. Deactivation
    # must transfer the entire caseload, even across pages.
    owner = aliased(User)
    assigned = (
        select(func.count())
        .select_from(Trainee)
        .join(owner, Trainee.user_id == owner.id)
        .where(Trainee.assigned_trainer_id == Trainer.id, owner.deleted_at.is_(None))
        .correlate(Trainer)
        .scalar_subquery()
    )
    filters = [User.deleted_at.is_(None), User.role != "admin"]
    if role:
        filters.append(User.role == role)
    if status:
        filters.append(User.is_active.is_(status == "active"))
    if q.strip():
        filters.append(
            or_(
                *(
                    field.icontains(q.strip(), autoescape=True)
                    for field in (User.name, User.username, User.code, User.user_code, User.email)
                )
            )
        )
    query = (
        select(User, Trainer, Trainee, assigned, func.count().over().label("total"))
        .select_from(User)
        .outerjoin(Trainer, Trainer.user_id == User.id)
        .outerjoin(Trainee, Trainee.user_id == User.id)
        .options(
            defer(User.password_hash),
            contains_eager(Trainer.user),
            contains_eager(Trainee.user),
            joinedload(Trainee.assigned_trainer)
            .load_only(Trainer.trainer_id)
            .lazyload(Trainer.user),
        )
        .where(*filters)
        .order_by(func.lower(User.name), User.code)
        .limit(size)
    )
    rows = db.execute(query.offset((page - 1) * size)).all()
    total = rows[0].total if rows else 0
    # An out-of-range page has no row to carry the window count.
    if not rows and page > 1:
        total = db.scalar(select(func.count()).select_from(User).where(*filters))
        page = max(1, (total + size - 1) // size)
        if total:
            rows = db.execute(query.offset((page - 1) * size)).all()
    items = []
    for user, coach, member, count, _ in rows:
        if coach:
            items.append(dict(**svc.trainer_info(coach), assignedCount=count))
        elif member:
            items.append(svc.member_info(db, member))
    result = {"items": items, "total": total, "page": page, "size": size}
    if include_choices:
        result["choices"] = roster_choices(db)
    return result


@router.get("/admin/choices")
def choices(actor: Admin, db: DB):
    return roster_choices(db)


def roster_choices(db):
    coaches = func.json_agg(
        aggregate_order_by(
            func.json_build_object("id", User.code, "name", User.name),
            func.lower(User.name),
            User.code,
        )
    ).filter(User.role == "trainer", User.is_active)
    # Reserve codes even after archiving; only send the next two suggestions.
    numbers = db.execute(
        select(
            coaches.label("coaches"),
            func.max(func.substring(User.code, r"^COACH-([0-9]{1,8})$").cast(Integer)),
            func.max(func.substring(User.code, r"^TRN-([0-9]{1,8})$").cast(Integer)),
        )
    ).one()
    return {
        "coaches": numbers.coaches or [],
        "trainerId": f"COACH-{(numbers[1] or 0) + 1:02d}",
        "traineeId": f"TRN-{max(100, numbers[2] or 0) + 1}",
    }
