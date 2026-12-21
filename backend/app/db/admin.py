from getpass import getpass

from pydantic import TypeAdapter
from sqlalchemy import select, text

from app.core.security import hasher
from app.db.session import Session
from app.models import User
from app.schemas import Username

if __name__ == "__main__":
    with Session.begin() as db:
        db.execute(text("select pg_advisory_xact_lock(160061)"))
        if db.scalar(select(User.id).where(User.role == "admin")):
            raise SystemExit("An administrator already exists")
        username = TypeAdapter(Username).validate_python(input("Admin username: "))
        password = getpass("Admin password: ")
        if not 12 <= len(password) <= 256 or password != getpass("Confirm: "):
            raise SystemExit("Use 12 to 256 characters and confirm")
        db.add(
            User(
                code="ADMIN-01",
                name="Gym Admin",
                username=username,
                role="admin",
                password_hash=hasher.hash(password),
            )
        )
