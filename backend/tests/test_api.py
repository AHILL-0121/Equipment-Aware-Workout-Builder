from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import pytest
from conftest import PASSWORD, login
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select

from app.core.config import settings
from app.db.base import now
from app.db.session import Session
from app.main import app
from app.models import Audit, Review, Version
from app.schemas import Constraints
from app.services import ml_service
from app.services.progress import counts, scheduled_day
from app.utils.dates import local_date

payload = {
    "trainee_id": "TRN-101",
    "experience_level": "intermediate",
    "goals": "strength",
    "restrictions": ["shoulder_injury"],
    "restriction_data_confirmed": True,
    "available_equipment": ["dumbbell", "bench"],
    "days_per_week": 3,
}
W = "/api/workouts/"
A = "/api/admin/"
T = "/api/trainee/"


def draft(c):
    r = c.post(W + "generate", json=payload)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "DRAFT" and "MOCK" in r.json()["source"]
    return r.json()


def review(c, v, action="approve"):
    return c.post(
        W + v["id"] + "/" + action,
        json={"version_id": v["version_id"], "reason": "Review"},
    )


def test_auth(client):
    c = client
    assert c.get("/api/health").status_code == 200
    assert c.get("/docs").status_code == 200
    assert c.get("/api/auth/me").status_code == 401
    assert (
        c.post(
            "/api/auth/login", json={"username": "coach", "password": "wrong"}
        ).status_code
        == 401
    )
    assert (
        c.post(
            "/api/auth/login", headers={"Origin": "https://other.example"}
        ).status_code
        == 403
    )
    assert (
        c.post(
            "/api/auth/login",
            json={"username": "coach", "password": PASSWORD, "role": "admin"},
        ).status_code
        == 401
    )
    assert login(c)["role"] == "trainer"
    assert c.get(A + "users").status_code == 403
    assert c.get(T + "profile").status_code == 403
    old = dict(c.cookies)
    assert c.post("/api/auth/refresh").status_code == 200
    with TestClient(app, headers={"X-CoachPlan": "1"}, cookies=old) as thief:
        assert thief.post("/api/auth/refresh").status_code == 401
        assert thief.get("/api/auth/me").status_code == 401
    assert (
        c.post(
            "/api/auth/change-password",
            json={"current_password": PASSWORD, "new_password": PASSWORD + "1"},
        ).status_code
        == 200
    )
    assert c.post("/api/auth/logout").status_code == 200
    assert c.get("/api/auth/me").status_code == 401
    assert (
        c.post(
            "/api/auth/login", json={"username": "coach", "password": PASSWORD}
        ).status_code
        == 401
    )
    assert (
        c.post(
            "/api/auth/login",
            json={"username": "coach", "password": PASSWORD + "1"},
        ).status_code
        == 200
    )


def test_accounts_and_access(client):
    c = client
    login(c, "admin")
    new = {
        "id": "COACH-02",
        "username": "second",
        "email": "two@example.com",
        "name": "Second Coach",
        "title": "Coach",
        "credentials": "Qualified",
        "gender": "female",
        "role": "trainer",
        "facility": "Gym",
        "passcode": PASSWORD,
    }
    r = c.post(A + "users", json=new)
    assert r.status_code == 201 and PASSWORD not in r.text
    assert c.post(A + "users", json=new).status_code == 409
    assert c.delete(A + "users/COACH-01").status_code == 409
    assert (
        c.post(
            A + "assign-trainer",
            json={"trainee_id": "TRN-101", "trainer_id": "COACH-02"},
        ).status_code
        == 200
    )
    login(c)
    assert c.get("/api/trainer/trainees/TRN-101").status_code == 404
    assert c.post(W + "generate", json=payload).status_code == 404
    login(c, "admin")
    assert c.delete(A + "users/COACH-02?reassign_to=COACH-01").status_code == 200
    assert c.get(A + "users/TRN-101").json()["assigned_trainer_id"] == "COACH-01"
    assert c.patch(A + "users/TRN-101", json={"is_active": False}).status_code == 200
    assert c.get(A + "trainees").json() == []
    assert c.patch(A + "users/TRN-101", json={"is_active": True}).status_code == 200
    assert c.get(A + "dashboard").json()["active_trainees"] == 1


def test_profile(client):
    c = client
    login(c, "adult")
    for data in [
        {"days_per_week": "3"},
        {"days_per_week": 8},
        {"restrictions": ["unknown"]},
        {"assigned_trainer_id": "COACH-02"},
    ]:
        assert c.patch(T + "profile", json=data).status_code == 422
    assert (
        c.patch(T + "profile", json={"restriction_data_confirmed": False}).status_code
        == 200
    )
    login(c)
    assert (
        c.post(
            W + "generate", json={**payload, "restriction_data_confirmed": False}
        ).status_code
        == 409
    )
    assert c.get("/api/trainer/dashboard").json()["draftPlans"] == {}


def test_adapter(client, monkeypatch):
    c = client
    login(c)
    v = draft(c)
    assert review(c, v).status_code == 200
    monkeypatch.setattr(settings, "ml_mode", "module")
    monkeypatch.setattr(settings, "ml_module", "unavailable_samson:recommend")
    assert c.post(W + "generate", json=payload).status_code == 503
    result = {"status": "abstained", "missing_information": ["Confirm profile"]}

    class Module:
        @staticmethod
        def recommend(data):
            assert data == payload
            return result

    monkeypatch.setattr(ml_service, "import_module", lambda name: Module)
    assert c.post(W + "generate", json=payload).json() == result
    exercise = {
        "exercise_id": "EX-999",
        "sets": 3,
        "reps": "8",
        "rpe": 6,
        "rest_seconds": 60,
    }
    result = {
        "status": "success",
        "rationale": "Review",
        "days": [{"day_number": i, "exercises": [exercise]} for i in range(1, 4)],
    }
    assert c.post(W + "generate", json=payload).status_code == 422
    exercise["exercise_id"] = "EX-003"
    assert c.post(W + "generate", json=payload).status_code == 409
    exercise["exercise_id"] = "EX-001"
    assert c.post(W + "generate", json=payload).json()["source"] == "ML"
    login(c, "adult")
    assert c.get(T + "workout/active").json()["version_id"] == v["version_id"]


def test_version_history_and_logs(client):
    c = client
    login(c)
    first = draft(c)
    login(c, "adult")
    assert c.get(T + "workout/active").json() is None
    assert review(c, first).status_code == 403
    login(c)
    assert review(c, first).status_code == 200
    assert review(c, first).status_code == 409
    assert review(c, draft(c), "reject").status_code == 200
    login(c, "adult")
    snapshot = c.get(T + "dashboard").json()
    assert snapshot["draftPlans"] == {}
    assert len(snapshot["week"]) == 7
    assert next(item for item in snapshot["week"] if item["date"] == snapshot["today"])["day"] == 1
    assert c.get(T + "workout/today").json()["day"]["day_number"] == 1
    data = {"version_id": first["version_id"], "day_number": 1, "status": "Completed"}
    assert c.post(T + "workout/log", json={**data, "day_number": 2}).status_code == 409
    for _ in range(2):
        entry = c.post(T + "workout/log", json=data).json()
    feedback = {
        "difficulty_rating": "optimal",
        "joint_discomfort": "none",
        "request_alternative": False,
        "note_category": "completed_as_prescribed",
    }
    assert (
        c.post(
            T + "workout/feedback", json={"log_id": entry["id"], "feedback": feedback}
        ).status_code
        == 200
    )
    stats = c.get(T + "progress").json()
    assert (
        stats["scheduled"] == stats["completed"] == 1
        and stats["monthly_adherence"] == 100
    )
    login(c)
    assert c.post("/api/trainer/feedback/" + entry["id"] + "/review").status_code == 200
    revision = review(c, first, "revise").json()
    assert revision["version"] == "v3"
    assert review(c, revision).status_code == 200
    versions = W + first["id"] + "/versions"
    assert [v["status"] for v in c.get(versions + "?limit=1&offset=1").json()] == [
        "REJECTED"
    ]
    assert c.get(versions + "?limit=101").status_code == 422
    assert [r["status"] for r in c.get(W + first["id"] + "/versions").json()] == [
        "ACTIVE",
        "REJECTED",
        "RETIRED",
    ]
    assert (
        c.get("/api/trainer/dashboard").json()["sessionLogs"][0]["plan_version"] == "v1"
    )


def test_inventory_and_rollback(client):
    c = client
    login(c)
    first = draft(c)
    assert review(c, first).status_code == 200
    second = draft(c)
    login(c, "admin")
    item = next(e for e in c.get("/api/equipment").json() if e["type"] == "dumbbell")
    assert c.delete("/api/equipment/" + item["id"]).json()["affected_plan_ids"] == [
        first["id"]
    ]
    assert c.get(A + "dashboard").json()["unavailable_equipment"] == 1
    assert (
        c.get("/api/exercises?equipment=dumbbell&q=Romanian").json()[0]["id"]
        == "EX-001"
    )
    login(c)
    assert review(c, second).status_code == 409
    assert c.post(W + "generate", json=payload).status_code == 409
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(Review)) == 1
        assert (
            db.scalar(
                select(func.count())
                .select_from(Audit)
                .where(Audit.action == "PLAN_APPROVED")
            )
            == 1
        )
    login(c, "adult")
    assert c.get(T + "workout/active").json() is None
    paused = c.get(T + "dashboard").json()
    assert paused["pauseReason"]
    assert not paused["week"] and not paused["activePlans"]
    assert (
        c.post(
            T + "workout/log",
            json={
                "version_id": first["version_id"],
                "day_number": 1,
                "status": "Missed",
            },
        ).status_code
        == 409
    )


def test_race(client):
    login(client)
    v = draft(client)
    cookies = dict(client.cookies)
    barrier = Barrier(2)

    def worker(_):
        with TestClient(app, headers={"X-CoachPlan": "1"}, cookies=cookies) as c:
            barrier.wait(timeout=10)
            return review(c, v).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(worker, range(2))) == [200, 409]
    with Session() as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(Version)
                .where(Version.status == "ACTIVE")
            )
            == 1
        )


def test_business_rules():
    # No eligible sessions is distinct from missing every eligible workout.
    assert counts([])["adherence_pct"] is None
    assert counts([None, {"status": "Completed"}])["adherence_pct"] == 100
    assert counts([{"status": "Missed"}])["adherence_pct"] == 0
    with pytest.raises(ValidationError):
        Constraints(**{**payload, "days_per_week": True})
    v = Version(approved_at=now(), days=[1, 2, 3])
    assert [scheduled_day(v, local_date() + timedelta(days=i)) for i in range(8)] == [
        1,
        None,
        2,
        None,
        3,
        None,
        None,
        1,
    ]


def test_mock_respects_constraints(monkeypatch):
    from app.services.workout_generator import (
        build_eligible_pool,
        normalize_equipment_name,
    )

    monkeypatch.setattr(settings, "ml_mode", "mock")
    monkeypatch.setattr(settings, "app_env", "development")
    assert normalize_equipment_name("Body Weight") == "bodyweight"
    assert normalize_equipment_name("Resistance Bands") == "resistance_band"
    assert normalize_equipment_name("dumbbells") == "dumbbell"

    with Session() as db:
        bodyweight_knee = Constraints(
            trainee_id="TRN-102",
            experience_level="beginner",
            goals="hypertrophy",
            restrictions=["knee_injury"],
            restriction_data_confirmed=True,
            available_equipment=["bodyweight"],
            days_per_week=3,
        )
        pool = build_eligible_pool(db, bodyweight_knee)
        res, source = ml_service.generate_plan(bodyweight_knee, pool, gender="female")
        assert res.status == "success"
        assert "MOCK" in source and "RULE-BASED" in source
        codes = {ex.exercise_id for day in res.days for ex in day.exercises}
        assert codes == {"EX-008", "EX-011"}
        assert "EX-001" not in codes

        impossible = Constraints(
            trainee_id="TRN-102",
            experience_level="beginner",
            goals="strength",
            restrictions=["knee_injury"],
            restriction_data_confirmed=True,
            available_equipment=["leg_press_machine"],
            days_per_week=2,
        )
        empty_pool = build_eligible_pool(db, impossible)
        abstention, _ = ml_service.generate_plan(impossible, empty_pool, gender="female")
        assert abstention.status == "abstained"
