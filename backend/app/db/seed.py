"""Insert missing development data without resetting credentials or user edits."""

import json
from pathlib import Path

from pydantic import TypeAdapter
from sqlalchemy import select, text

from app.core.config import settings
from app.core.security import hasher
from app.db.session import Session
from app.models import Equipment, Exercise, User
from app.schemas import Catalogue, Gear, Inventory, Username
from app.services.catalogue import inventory, save_exercise


def seed(db):
    if settings.production:
        raise RuntimeError("Development seed disabled in production")
    if (
        not settings.seed_admin_username
        or not settings.seed_admin_password.get_secret_value()
    ):
        raise ValueError(
            "Set SEED_ADMIN_USERNAME and SEED_ADMIN_PASSWORD in backend/.env"
        )
    username = TypeAdapter(Username).validate_python(settings.seed_admin_username)
    password = settings.seed_admin_password.get_secret_value()
    # Only the configured initial development admin may use a short demo password.
    minimum = 8 if settings.app_env == "development" else 10
    if not minimum <= len(password) <= 256:
        raise ValueError(f"Seed password must contain {minimum} to 256 characters")

    db.execute(text("select pg_advisory_xact_lock(160061)"))
    admin = db.scalar(
        select(User).where(User.role == "admin").order_by(User.created_at)
    )
    created = admin is None
    if created:
        admin = User(
            code="ADMIN-01",
            name="Gym Admin",
            username=username,
            role="admin",
            development_only=settings.app_env == "development",
            password_hash=hasher.hash(password),
        )
        db.add(admin)
        db.flush()

    equipment = set(db.scalars(select(Equipment.name)))
    added_gear = 0
    for gear in Gear:
        if gear not in equipment:
            inventory(db, admin, Equipment(), Inventory(name=gear, category="Training"))
            added_gear += 1

    existing = db.execute(select(Exercise.code, Exercise.name)).all()
    codes = {code.casefold() for code, _ in existing}
    names = {name.casefold() for _, name in existing}
    added_exercises = 0
    for row in json.loads(
        Path(__file__).with_name("development.json").read_text(encoding="utf8")
    ):
        exercise = Catalogue(**row)
        if not exercise.is_verified:
            raise ValueError("Only verified exercises may be seeded")
        if exercise.code.casefold() in codes or exercise.name.casefold() in names:
            continue
        save_exercise(db, admin, exercise)
        codes.add(exercise.code.casefold())
        names.add(exercise.name.casefold())
        added_exercises += 1
    return {
        "admins_created": int(created),
        "equipment_added": added_gear,
        "exercises_added": added_exercises,
    }


if __name__ == "__main__":
    with Session.begin() as db:
        result = seed(db)
    print(result)
