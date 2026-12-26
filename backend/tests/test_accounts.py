from secrets import token_urlsafe

import pytest
from conftest import PASSWORD, TEMPORARY, finish_onboarding, login
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.core.security import verify
from app.db.seed import seed
from app.db.session import Session
from app.main import app
from app.models import Equipment, User

USERS = "/api/admin/users"
LOGIN = "/api/auth/login"


def test_only_admin_and_catalogues(seeded, monkeypatch):
    with Session.begin() as db:
        admin = db.scalars(select(User)).one()
        assert admin.username == "admin" and admin.email is None
        assert verify(admin.password_hash, PASSWORD)
        original = admin.password_hash
        db.scalar(select(Equipment)).category = "Custom"
        monkeypatch.setattr(
            settings, "seed_admin_password", SecretStr(token_urlsafe(16))
        )
        assert sum(seed(db).values()) == 0
        assert db.scalars(select(User.password_hash)).one() == original
        assert db.scalar(select(Equipment).where(Equipment.category == "Custom"))
    login(seeded, "admin")
    data = seeded.get("/api/admin/dashboard").json()
    assert len(data["equipmentInventory"]) == 8 and len(data["exercises"]) == 20
    assert data["trainers"] == data["trainees"] == data["sessionLogs"] == []
    assert not data["activePlans"] and not data["draftPlans"]


def test_unassigned_and_lifecycle(seeded):
    c = seeded
    login(c, "admin")
    body = {
        "role": "trainee",
        "username": "Member.One",
        "name": "Member",
        "gender": "male",
        "passcode": TEMPORARY,
        "trainee_id": "TEST-1",
        "experience_level": "beginner",
        "goals": "strength",
        "restrictions": [],
        "restriction_data_confirmed": False,
        "available_equipment": ["bodyweight"],
        "days_per_week": 1,
    }
    assert c.post(USERS, json={**body, "passcode": PASSWORD[:8]}).status_code == 422
    assert c.post(USERS, json=body).status_code == 201
    assert (
        c.post(
            USERS, json={**body, "username": "member.one", "trainee_id": "TEST-2"}
        ).status_code
        == 409
    )
    path = USERS + "/TEST-1"
    assert c.patch(path, json={"role": "admin"}).status_code == 422
    with TestClient(app, headers={"X-CoachPlan": "1"}) as member:
        finish_onboarding(member, "member.one")
        assert member.get("/api/trainee/dashboard").json()["trainers"] == []
        assert member.post(USERS, json=body).status_code == 403
        assert (
            member.patch("/api/trainee/profile", json={"role": "admin"}).status_code
            == 422
        )
        reset = token_urlsafe(16)
        r = c.patch(
            path,
            json={"username": "updated", "new_password": reset, "days_per_week": 4},
        )
        assert r.json()["days_per_week"] == 4 and reset not in r.text
        assert member.post("/api/auth/refresh").status_code == 401
        credentials = {"username": "updated", "password": reset}
        assert (
            member.post(LOGIN, json={**credentials, "password": PASSWORD}).status_code
            == 401
        )
        assert member.post(LOGIN, json=credentials).status_code == 200
        assert c.patch(path, json={"is_active": False}).status_code == 200
        assert member.get("/api/auth/me").status_code == 401
        assert member.post(LOGIN, json=credentials).status_code == 401
        assert c.patch(path, json={"is_active": True}).status_code == 200
        assert member.post(LOGIN, json=credentials).status_code == 200
        assert c.delete(path).status_code == 200
        assert c.patch(path, json={"is_active": True}).status_code == 404
        assert member.post(LOGIN, json=credentials).status_code == 401
        assert member.get("/api/auth/me").status_code == 401


def test_demo_guard(seeded, monkeypatch):
    with Session.begin() as db:
        monkeypatch.setattr(settings, "seed_admin_password", SecretStr(PASSWORD[:8]))
        with pytest.raises(ValueError):
            seed(db)
        db.scalar(select(User)).development_only = True
    assert (
        seeded.post(LOGIN, json={"username": "admin", "password": PASSWORD}).status_code
        == 401
    )
    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(RuntimeError, match="Rotate"), TestClient(app):
        pass
    with Session() as db, pytest.raises(RuntimeError):
        seed(db)


def test_admin_rotation_survives_reseed(seeded, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "development")
    with Session.begin() as db:
        db.scalar(select(User)).development_only = True
    login(seeded, "admin")
    path = "/api/auth/change-password"
    body = {"current_password": PASSWORD, "new_password": PASSWORD[:11]}
    assert seeded.post(path, json=body).status_code == 422
    replacement = token_urlsafe(20)
    body["new_password"] = replacement
    assert seeded.post(path, json=body).status_code == 200
    with Session.begin() as db:
        assert sum(seed(db).values()) == 0
        admin = db.scalars(select(User)).one()
        assert not admin.development_only
        assert verify(admin.password_hash, replacement)
        assert not verify(admin.password_hash, PASSWORD)


def test_roster_pages_and_login_after_restart(client):
    url = LOGIN + "?include_overview=true"
    coach = client.post(url, json={"username": "coach", "password": PASSWORD})
    assert coach.status_code == 200 and "overview" not in coach.json()
    admin = client.post(url, json={"username": "admin", "password": PASSWORD})
    assert admin.status_code == 200 and "password_hash" not in admin.text
    login(client, "admin")
    overview = client.get("/api/admin/dashboard?summary=true").json()
    assert admin.json()["overview"] == overview
    assert overview["accountCounts"] == {
        "trainers": 1,
        "trainees": 1,
        "active": 2,
        "inactive": 0,
    }
    assert "activePlans" not in overview and "sessionLogs" not in overview
    r = client.get("/api/admin/roster?size=1&role=trainer&q=COACH")
    assert r.json()["items"][0]["assignedCount"] == 1 and "password_hash" not in r.text
    assert (
        client.get("/api/admin/roster?size=1&page=2").json()["items"][0][
            "assigned_trainer_id"
        ]
        == "COACH-01"
    )
    choices = client.get("/api/admin/choices").json()
    assert choices["trainerId"] == "COACH-02"
    page = client.get("/api/admin/roster?include_choices=true&page=99&size=1").json()
    assert page["page"] == 2 and page["total"] == 2 and page["choices"] == choices
    assert page["items"][0]["assigned_trainer_id"] == "COACH-01"
    empty = client.get("/api/admin/roster?page=3&q=nobody&include_choices=true").json()
    assert empty["items"] == [] and empty["page"] == 1 and empty["choices"] == choices
    assert overview["auditLogs"] and len(overview["equipmentInventory"]) == 8
    new = {
        "role": "trainer",
        "gender": "female",
        "username": " MiXeD.Test ",
        "password": TEMPORARY,
        "id": "COACH-02",
        "title": "Coach",
        "credentials": "Test",
        "name": "Test Coach",
    }
    response = client.post(USERS, json=new)
    assert response.status_code == 201 and response.json()["is_active"]
    with Session() as db:
        user = db.scalar(select(User).where(User.code == "COACH-02"))
        assert user.username == "MiXeD.Test" and verify(user.password_hash, TEMPORARY)
    Session.kw["bind"].dispose()
    with TestClient(app, headers={"X-CoachPlan": "1"}) as fresh:
        assert finish_onboarding(fresh, " mixed.test ")["role"] == "trainer"
        assert fresh.get("/api/admin/roster?include_choices=true").status_code == 403
        assert fresh.get("/api/admin/roster").status_code == 403
        assert fresh.get("/api/trainer/dashboard?include_catalogue=false").json()["exercises"] == []
        assert fresh.post("/api/auth/logout").status_code == 200
        login(fresh, "MIXED.TEST")
    with Session.begin() as db:
        db.scalar(select(User).where(User.code == "COACH-02")).password_hash = "invalid"
    assert (
        client.post(
            LOGIN, json={"username": "mixed.test", "password": PASSWORD}
        ).status_code
        == 401
    )
    assert (
        client.patch(USERS + "/COACH-02", json={"new_password": PASSWORD}).status_code
        == 200
    )
    login(client, "mixed.test")
