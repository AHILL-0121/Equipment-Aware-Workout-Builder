import os
import secrets

import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url

url = os.environ.get("TEST_DATABASE_URL", "")
if (
    not url
    or make_url(url).host not in {"127.0.0.1", "localhost"}
    or make_url(url).database != "coachplan_test"
):
    raise RuntimeError(
        "Set TEST_DATABASE_URL to a disposable local coachplan_test PostgreSQL database"
    )
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=url,
    JWT_SECRET_KEY=secrets.token_hex(40),
    ML_MODE="mock",
    FRONTEND_URL="http://localhost:3000",
)

from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import settings
from app.db.seed import seed
from app.db.session import Session
from app.main import app
from app.models import Base

PASSWORD = secrets.token_urlsafe(16)
TEMPORARY = secrets.token_urlsafe(16)


@pytest.fixture
def seeded(monkeypatch):
    monkeypatch.setattr(settings, "seed_admin_username", "admin")
    monkeypatch.setattr(settings, "seed_admin_password", SecretStr(PASSWORD))
    with Session.begin() as db:
        db.execute(
            text(
                "TRUNCATE "
                + ",".join("coachplan." + t.name for t in Base.metadata.sorted_tables)
            )
        )
        seed(db)
    with TestClient(app, headers={"X-CoachPlan": "1"}) as c:
        yield c


@pytest.fixture
def client(seeded):
    c = seeded
    login(c, "admin")
    common = {"gender": "female", "passcode": TEMPORARY}
    trainer = dict(
        common,
        role="trainer",
        id="COACH-01",
        name="Test Coach",
        username="coach",
        title="Trainer",
        credentials="Qualified",
    )
    trainee = dict(
        common,
        role="trainee",
        trainee_id="TRN-101",
        name="Test Member",
        username="adult",
        assigned_trainer_id="COACH-01",
        experience_level="intermediate",
        goals="strength",
        restrictions=["shoulder_injury"],
        restriction_data_confirmed=True,
        available_equipment=["dumbbell", "bench"],
        days_per_week=3,
    )
    for body in (trainer, trainee):
        assert c.post("/api/admin/users", json=body).status_code == 201
    assert c.post("/api/auth/logout").status_code == 200
    for body in (trainer, trainee):
        finish_onboarding(c, body["username"])
        assert c.post("/api/auth/logout").status_code == 200
    return c


def finish_onboarding(c, username):
    response = c.post(
        "/api/auth/login", json={"username": username, "password": TEMPORARY}
    )
    assert response.status_code == 200 and response.json()["must_change_password"]
    changed = c.post(
        "/api/auth/change-password",
        json=dict(current_password=TEMPORARY, new_password=PASSWORD, confirm_password=PASSWORD),
    )
    assert changed.status_code == 200 and not changed.json()["must_change_password"]
    return changed.json()


def login(c, username="coach"):
    response = c.post(
        "/api/auth/login", json={"username": username, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    return response.json()
