from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import contains_eager, joinedload

from app.models import Audit, Plan, Trainee, Trainer, User, Version


def required(value, detail="Record not found"):
    if value is None:
        raise HTTPException(404, detail)
    return value


def trainer(db, code):
    return required(
        db.scalar(
            select(Trainer)
            .join(User)
            .options(contains_eager(Trainer.user).defer(User.password_hash))
            .where(Trainer.trainer_id == code, User.is_active)
        ),
        "Active trainer not found",
    )


def visible_trainees(actor):
    query = (
        select(Trainee)
        .join(User)
        .where(User.is_active)
        .options(
            contains_eager(Trainee.user).defer(User.password_hash),
            joinedload(Trainee.assigned_trainer)
            .load_only(Trainer.trainer_id)
            .lazyload(Trainer.user),
        )
    )
    if actor.role == "trainer":
        query = query.where(
            Trainee.assigned_trainer_id
            == select(Trainer.id).where(Trainer.user_id == actor.id).scalar_subquery()
        )
    elif actor.role == "trainee":
        query = query.where(Trainee.user_id == actor.id)
    return query


def trainee(db, actor, code):
    query = visible_trainees(actor).where(Trainee.trainee_id == code)
    return required(db.scalar(query), "Trainee not found")


def owned_plan(db, actor, plan_id):
    query = (
        visible_trainees(actor)
        .join(Plan, Plan.trainee_id == Trainee.id)
        .add_columns(Plan)
        .where(Plan.id == plan_id)
    )
    member, plan = required(db.execute(query).one_or_none())
    return plan, member


def latest(db, plan):
    return db.scalar(
        select(Version)
        .where(Version.plan_id == plan.id)
        .order_by(Version.version_number.desc())
        .limit(1)
    )


def audit(db, actor, action, kind, key, summary, version=""):
    db.add(
        Audit(
            user_id=actor.id,
            action=action,
            entity_type=kind,
            entity_id=str(key),
            version=version,
            summary=summary,
        )
    )
