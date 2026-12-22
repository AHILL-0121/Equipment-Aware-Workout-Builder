from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.core.dependencies import DB, Actor, Admin
from app.models import Equipment, Exercise
from app.repositories.access import required
from app.schemas import Catalogue, Gear, Inventory, InventoryPatch, Level
from app.services.catalogue import (
    equipment_view,
    exercise_view,
    inventory,
    metadata,
    save_exercise,
)

router = APIRouter(tags=["Equipment and exercises"])


@router.get("/equipment")
def equipment(db: DB, actor: Actor, available: bool | None = None):
    query = select(Equipment).order_by(Equipment.name)
    if available is not None:
        query = query.where(Equipment.is_available == available)
    return [equipment_view(e) for e in db.scalars(query)]


@router.post("/equipment", status_code=201)
def add_equipment(body: Inventory, db: DB, actor: Admin):
    return inventory(db, actor, Equipment(), body)


@router.patch("/equipment/{id}")
def update_equipment(id: UUID, body: InventoryPatch, db: DB, actor: Admin):
    return inventory(db, actor, required(db.get(Equipment, id)), body)


@router.delete("/equipment/{id}")
def remove_equipment(id: UUID, db: DB, actor: Admin):
    return update_equipment(id, InventoryPatch(is_available=False), db, actor)


@router.get("/exercises")
def exercises(
    db: DB,
    actor: Actor,
    equipment: Gear | None = None,
    experience_level: Level | None = None,
    q: str = Query("", max_length=160),
):
    query = (
        select(Exercise)
        .options(joinedload(Exercise.equipment).load_only(Equipment.name))
        .where(Exercise.is_verified)
        .order_by(Exercise.code)
    )
    if q:
        query = query.where(Exercise.name.icontains(q, autoescape=True))
    if equipment:
        query = query.where(Exercise.equipment.any(Equipment.name == equipment))
    if experience_level:
        query = query.where(Exercise.experience_level == experience_level)
    return [exercise_view(e) for e in db.scalars(query).unique()]


@router.post("/exercises", status_code=201)
def add_exercise(body: Catalogue, db: DB, actor: Admin):
    return save_exercise(db, actor, body)


@router.patch("/exercises/{code}")
def update_exercise(code: str, body: dict, db: DB, actor: Admin):
    row = required(db.scalar(select(Exercise).where(Exercise.code == code)))
    try:
        values = Catalogue.model_validate(metadata(row) | body)
    except ValidationError as exc:
        raise HTTPException(
            422, "Invalid exercise metadata for " + str(exc.errors()[0]["loc"][0])
        )
    return save_exercise(db, actor, values, row)


@router.delete("/exercises/{code}")
def remove_exercise(code: str, db: DB, actor: Admin):
    return update_exercise(code, {"is_verified": False}, db, actor)
