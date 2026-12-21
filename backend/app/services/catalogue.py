from fastapi import HTTPException
from sqlalchemy import select

from app.models import Equipment, Exercise, ExerciseEquipment, Item, Version
from app.repositories.access import audit
from app.services.accounts import pause
from app.utils.dates import local_date


def equipment_view(row):
    return {
        "id": row.id,
        "type": row.name,
        "label": row.name.replace("_", " ").title(),
        "category": row.category,
        "units_total": row.units_total,
        "units_operational": row.units_operational,
        "is_available": row.is_available,
        "status": "Available" if row.is_available else "Out of Service",
        "zone": row.zone,
        "last_inspected": local_date(row.updated_at),
        "maintenance_note": row.maintenance_note,
    }


def affected(db, actor, exercises, reason):
    versions = (
        db.scalars(
            select(Version)
            .join(Item)
            .where(Version.status == "ACTIVE", Item.exercise_id.in_(exercises))
        )
        .unique()
        .all()
    )
    for v in versions:
        pause(db, actor, v, reason)
    return [v.plan_id for v in versions]


def inventory(db, actor, row, body):
    data = body.model_dump(exclude_none=True, mode="json")
    total = data.get("units_total", row.units_total or 1)
    count = data.get(
        "units_operational",
        row.units_operational if row.units_operational is not None else total,
    )
    if "is_available" in data and "units_operational" not in data:
        count = total if data["is_available"] else 0
    if count > total or data.get("is_available", count > 0) != (count > 0):
        raise HTTPException(422, "Check total, operational units and availability")
    for k, v in data.items():
        setattr(row, k, v)
    row.units_total = total
    row.units_operational = count
    row.is_available = count > 0
    row.updated_by = actor.id
    db.add(row)
    db.flush()
    plans = []
    if not count:
        plans = affected(
            db,
            actor,
            select(ExerciseEquipment.exercise_id).where(
                ExerciseEquipment.equipment_id == row.id
            ),
            f"{row.name} out of service",
        )
    audit(
        db,
        actor,
        "EQUIPMENT_STATUS_CHANGED",
        "equipment",
        row.name,
        f"{row.name} updated, {len(plans)} plans paused",
    )
    return dict(**equipment_view(row), affected_plan_ids=plans)


def metadata(ex):
    return dict(
        code=ex.code,
        name=ex.name,
        muscle_group=ex.muscle_group,
        experience_level=ex.experience_level,
        contraindications=ex.contraindications,
        equipment=[e.name for e in ex.equipment],
        is_verified=ex.is_verified,
        source_note=ex.source_note,
        **ex.details,
    )


def exercise_view(ex):
    return dict(
        **metadata(ex),
        id=ex.code,
        primary_muscle=ex.muscle_group,
        min_experience=ex.experience_level,
        contraindicated_restrictions=ex.contraindications,
        required_equipment=ex.equipment[0].name,
    )


def save_exercise(db, actor, body, row=None):
    gear = db.scalars(
        select(Equipment)
        .where(Equipment.name.in_(body.equipment))
        .order_by(Equipment.name)
    ).all()
    if len(gear) != len(body.equipment):
        raise HTTPException(422, "Register all required equipment first")
    plans = []
    if row:
        if row.code != body.code:
            raise HTTPException(422, "Exercise IDs cannot change")
        plans = affected(db, actor, [row.id], f"Catalogue entry changed for {row.code}")
    else:
        row = Exercise()
    data = body.model_dump(mode="json", exclude={"equipment"})
    for k in (
        "code",
        "name",
        "muscle_group",
        "experience_level",
        "contraindications",
        "is_verified",
        "source_note",
    ):
        setattr(row, k, data.pop(k))
    row.details = data
    row.equipment = gear
    db.add(row)
    audit(db, actor, "CATALOGUE_UPDATED", "exercise", row.code, f"Updated {row.code}")
    db.flush()
    return dict(**exercise_view(row), affected_plan_ids=plans)
