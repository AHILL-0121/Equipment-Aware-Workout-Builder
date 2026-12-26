from datetime import timedelta
from unittest.mock import Mock

import jwt
import pytest
from conftest import PASSWORD, TEMPORARY, finish_onboarding, login
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select

from app.core.config import Settings, settings
from app.db.base import now
from app.db.session import Session
from app.main import app
from app.models import Log
from app.schemas import Constraints
from app.services import ml_service


def test_expiry_csrf_and_secret_redaction(client):
    login(client)
    token = client.cookies["access"]
    secret = settings.jwt_secret_key.get_secret_value()
    claims = jwt.decode(token, secret, algorithms=["HS256"])
    claims["exp"] = now() - timedelta(seconds=10)
    with TestClient(
        app, cookies={"access": jwt.encode(claims, secret, algorithm="HS256")}
    ) as expired:
        assert expired.get("/api/auth/me").status_code == 401
        assert expired.post("/api/auth/logout").status_code == 403
    invalid = client.post(
        "/api/auth/login", json={"email": "invalid", "password": PASSWORD}
    )
    assert invalid.status_code == 422 and PASSWORD not in invalid.text
    result = client.get("/api/trainer/dashboard")
    assert not any(
        field in result.text for field in ("password_hash", "passcode", PASSWORD)
    )
    with pytest.raises(ValidationError):
        Settings(
            app_env="production", frontend_url="https://example.com", ml_mode="mock"
        )


def test_manual_immutable_edit_and_history_after_deactivation(client):
    c = client
    login(c)
    exercise = {
        "exercise_id": "EX-001",
        "sets": 3,
        "reps": "5-8",
        "rpe": 6,
        "rest_seconds": 120,
    }
    days = [{"day_number": i, "exercises": [exercise]} for i in range(1, 4)]
    r = c.post(
        "/api/workouts/manual-draft",
        json={
            "trainee_id": "TRN-101",
            "schedule": {"days": days, "rationale": "Trainer prescription"},
        },
    )
    assert r.status_code == 200, r.text
    original = r.json()
    root = "/api/workouts/" + original["id"]
    exercise["sets"] = 4
    body = {"version_id": original["version_id"], "days": days}
    replacement = c.patch(root + "/draft", json=body).json()
    assert replacement["source"] == "Manual"
    assert replacement["version_id"] != original["version_id"]
    assert c.patch(root + "/draft", json=body).status_code == 409
    body["version_id"] = replacement["version_id"]
    assert (
        c.post(root + "/approve", json={"version_id": body["version_id"]}).status_code
        == 200
    )
    assert c.patch(root + "/draft", json=body).status_code == 409
    assert [
        v["days"][0]["exercises"][0]["sets"] for v in c.get(root + "/versions").json()
    ] == [4, 3]
    login(c, "adult")
    assert (
        c.post(
            "/api/trainee/workout/log",
            json={
                "version_id": body["version_id"],
                "day_number": 1,
                "status": "Missed",
            },
        ).status_code
        == 200
    )
    old = dict(c.cookies)
    login(c, "admin")
    assert c.delete("/api/admin/users/TRN-101").status_code == 200
    with TestClient(app, cookies=old) as previous:
        assert previous.get("/api/trainee/profile").status_code == 401
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(Log)) == 1
        assert str(db.scalar(select(Log.plan_version_id))) == body["version_id"]


def test_catalogue_contract_and_trainee_creation(client):
    c = client
    login(c, "admin")
    profile = {
        "role": "trainee",
        "trainee_id": "TRN-102",
        "assigned_trainer_id": "COACH-01",
        "name": "Adult Two",
        "gender": "female",
        "username": "adult2",
        "email": "adult2@example.com",
        "passcode": TEMPORARY,
        "experience_level": "beginner",
        "goals": "strength",
        "available_equipment": ["bench"],
        "days_per_week": 1,
        "restrictions": [],
        "restriction_data_confirmed": True,
    }
    assert c.post("/api/admin/users", json=profile).status_code == 201
    ex = {
        "code": "TEST-1",
        "name": "Fixture",
        "muscle_group": "Test",
        "experience_level": "beginner",
        "equipment": ["bench", "dumbbell"],
        "contraindications": [],
        "is_verified": True,
        "source_note": "Fixture",
    }
    assert c.post("/api/exercises", json=ex).status_code == 201
    assert (
        c.patch("/api/exercises/TEST-1", json={"name": "Fixture updated"}).status_code
        == 200
    )
    login(c)
    data = {
        "trainee_id": "TRN-102",
        "schedule": {
            "rationale": "test",
            "days": [
                {
                    "day_number": 1,
                    "exercises": [
                        {
                            "exercise_id": "TEST-1",
                            "sets": 2,
                            "reps": "5",
                            "rpe": 7,
                            "rest_seconds": 60,
                        }
                    ],
                }
            ],
        },
    }
    assert c.post("/api/workouts/manual-draft", json=data).status_code == 409
    assert c.delete("/api/exercises/TEST-1").status_code == 403
    login(c, "admin")
    assert c.delete("/api/exercises/TEST-1").status_code == 200
    assert c.get("/api/exercises?q=fixture").json() == []
    finish_onboarding(c, "adult2")
    assert len(c.get("/api/trainee/dashboard").json()["trainees"]) == 1
    assert "TRN-101" not in c.get("/api/trainee/dashboard").text


def test_ml_http_contract(monkeypatch):
    data = Constraints(
        trainee_id="TRN-101",
        experience_level="beginner",
        goals="strength",
        restrictions=[],
        available_equipment=["dumbbell"],
        days_per_week=1,
        restriction_data_confirmed=True,
    )
    monkeypatch.setattr(settings, "ml_mode", "api")
    monkeypatch.setattr(settings, "ml_service_url", "https://ml.example.com/generate")
    response = Mock()
    response.json.return_value = {
        "status": "abstained",
        "missing_information": ["Incomplete data"],
    }
    post = Mock(return_value=response)
    monkeypatch.setattr(ml_service.httpx, "post", post)
    assert ml_service.recommend(data).status == "abstained"
    post.assert_called_once_with(
        settings.ml_service_url, json=data.model_dump(mode="json"), timeout=10
    )
    assert len(post.call_args.kwargs["json"]) == 7


def test_openapi_and_manual_mode(client, monkeypatch):
    spec = client.get("/openapi.json").json()
    assert any(
        p["name"] == "X-CoachPlan"
        for p in spec["paths"]["/api/auth/login"]["post"]["parameters"]
    )
    monkeypatch.setattr(settings, "ml_mode", "disabled")
    login(client)
    profile = client.get("/api/trainer/trainees/TRN-101").json()
    profile = {k: profile[k] for k in Constraints.model_fields}
    assert client.post("/api/workouts/generate", json=profile).status_code == 503
    assert client.get("/api/trainer/dashboard").json()["draftPlans"] == {}


def test_browser_session_restore(client):
    path = "/api/auth/session"
    anonymous = client.post(path)
    assert anonymous.status_code == 200 and anonymous.json() is None
    assert client.get("/api/auth/me").status_code == 401
    user = login(client)
    old = client.cookies["refresh"]
    assert client.post(path).json() == user
    assert client.cookies["refresh"] == old
    client.cookies.delete("access")
    assert client.post(path).json() == user
    assert client.cookies["refresh"] != old
    client.post("/api/auth/logout")
    assert client.post(path).json() is None
