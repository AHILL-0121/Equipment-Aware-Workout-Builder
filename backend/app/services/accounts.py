from fastapi import HTTPException
from sqlalchemy import select

from app.core.security import hasher, revoke_all
from app.db.base import now
from app.models import Plan, Trainee, Trainer, User, Version
from app.repositories.access import audit, required, trainer
from app.schemas import Constraints, ProfilePatch


def constraints(t):
    return Constraints.model_validate(t, from_attributes=True)


def info(user):
    initials = "".join(word[0] for word in user.name.split()[:2]).upper()
    return {
        "id": user.code,
        "user_code": user.user_code,
        "name": user.name,
        "username": user.username,
        "email": user.email,
        "gender": user.gender,
        "role": user.role,
        "is_active": user.is_active,
        "initials": initials,
    }


def trainer_info(t):
    return dict(
        **info(t.user),
        title=t.specialization,
        credentials=t.qualification,
        facility=t.facility,
    )


def member_info(db, t):
    return dict(
        **info(t.user),
        **constraints(t).model_dump(mode="json"),
        assigned_trainer_id=t.assigned_trainer.trainer_id
        if t.assigned_trainer_id
        else None,
    )


def account(db, code):
    return required(
        db.scalar(
            select(User).where(
                User.code == code, User.role != "admin", User.deleted_at.is_(None)
            )
        )
    )


def details(db, user):
    if user.role == "trainer":
        return trainer_info(
            db.scalar(select(Trainer).where(Trainer.user_id == user.id))
        )
    return member_info(db, db.scalar(select(Trainee).where(Trainee.user_id == user.id)))


def create(db, actor, body):
    code = body.id if body.role == "trainer" else body.trainee_id
    user = User(
        code=code,
        name=body.name,
        username=body.username,
        email=body.email.lower() if body.email else None,
        gender=body.gender,
        role=body.role,
        is_active=True,
        must_change_password=True,
        password_hash=hasher.hash(body.password),
    )
    db.add(user)
    db.flush()
    if user.role == "trainer":
        profile = Trainer(
            user_id=user.id,
            trainer_id=code,
            specialization=body.title,
            qualification=body.credentials,
            facility=body.facility,
        )
    else:
        profile = Trainee(
            user_id=user.id,
            assigned_trainer_id=trainer(db, body.assigned_trainer_id).id
            if body.assigned_trainer_id
            else None,
            **body.model_dump(include=set(Constraints.model_fields), mode="json"),
        )
    profile.user = user
    db.add(profile)
    audit(db, actor, "ACCOUNT_CREATED", "user", code, f"Created {user.role} {code}")
    db.flush()
    return trainer_info(profile) if user.role == "trainer" else member_info(db, profile)


def assign(db, actor, t, new):
    t.assigned_trainer_id = new.id
    t.assigned_trainer = new
    plan = db.scalar(select(Plan).where(Plan.trainee_id == t.id))
    if plan:
        plan.trainer_id = new.id
    audit(
        db,
        actor,
        "ASSIGNED",
        "trainee",
        t.trainee_id,
        f"Assigned {t.trainee_id} to {new.trainer_id}",
    )


def pause(db, actor, version, reason):
    if version and version.status == "ACTIVE":
        version.status = "PAUSED"
        version.ended_at = now()
        version.pause_reason = reason
        audit(
            db,
            actor,
            "PLAN_PAUSED",
            "plan",
            version.plan_id,
            reason,
            f"v{version.version_number}",
        )


def change(db, actor, user, body, *, delete=False):
    db.refresh(user, with_for_update=True)
    if body.name:
        user.name = body.name
    if body.username:
        user.username = body.username
    if "email" in body.model_fields_set:
        user.email = body.email.lower() if body.email else None
    if body.new_password:
        user.password_hash = hasher.hash(body.new_password)
        user.must_change_password = True
        revoke_all(db, user.id)
        audit(
            db,
            actor,
            "PASSWORD_RESET",
            "user",
            user.code,
            f"Reset password for {user.code}",
        )
    if body.gender:
        user.gender = body.gender
    if user.role == "trainer":
        profile = db.scalar(select(Trainer).where(Trainer.user_id == user.id))
        profile.specialization = body.title or profile.specialization
        profile.qualification = body.credentials or profile.qualification
        profile.facility = body.facility or profile.facility
        if body.is_active is False:
            members = db.scalars(
                select(Trainee)
                .join(User)
                .where(
                    Trainee.assigned_trainer_id == profile.id, User.deleted_at.is_(None)
                )
            ).all()
            if members:
                if not body.reassign_to or body.reassign_to == user.code:
                    raise HTTPException(
                        409, "Reassign trainees to another active trainer first"
                    )
                target = trainer(db, body.reassign_to)
                for member in members:
                    assign(db, actor, member, target)
    else:
        t = db.scalar(select(Trainee).where(Trainee.user_id == user.id))
        fields = body.model_dump(
            include=set(ProfilePatch.model_fields) - {"gender"}, exclude_none=True
        )
        if fields:
            update_profile(db, actor, t, ProfilePatch(**fields))
    if user.role == "trainee" and body.is_active is False:
        plan = db.scalar(select(Plan).where(Plan.trainee_id == t.id))
        if plan and plan.active_version_id:
            pause(
                db,
                actor,
                db.get(Version, plan.active_version_id),
                "Account deactivated",
            )
    if delete:
        user.deleted_at = now()
    if body.is_active is not None:
        user.is_active = body.is_active
        if not user.is_active:
            revoke_all(db, user.id)
    audit(
        db,
        actor,
        "ACCOUNT_DELETED" if delete else "ACCOUNT_UPDATED",
        "user",
        user.code,
        f"Archived {user.code}"
        if delete
        else f"Updated {user.code} ({'active' if user.is_active else 'inactive'})",
    )
    db.flush()
    return details(db, user)


def update_profile(db, actor, t, body):
    changes = body.model_dump(mode="json", exclude_none=True)
    if gender := changes.pop("gender", None):
        t.user.gender = gender
    if "restrictions" in changes and changes["restrictions"] != t.restrictions:
        changes.setdefault("restriction_data_confirmed", False)
    if any(getattr(t, k) != v for k, v in changes.items()):
        for k, v in changes.items():
            setattr(t, k, v)
        plan = db.scalar(select(Plan).where(Plan.trainee_id == t.id))
        if plan and plan.active_version_id:
            pause(
                db,
                actor,
                db.get(Version, plan.active_version_id),
                "Training constraints changed. Trainer review required.",
            )
    audit(
        db,
        actor,
        "CONSTRAINTS_UPDATED",
        "trainee",
        t.trainee_id,
        f"Updated profile for {t.trainee_id}",
    )
    return member_info(db, t)
