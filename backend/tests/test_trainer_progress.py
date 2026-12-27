from datetime import timedelta
from uuid import UUID

from conftest import TEMPORARY, finish_onboarding, login
from sqlalchemy import select
from test_api import draft, review

from app.db.base import now
from app.db.session import Session
from app.models import Log, Plan, Version
from app.services.progress import counts
from app.utils.dates import local_date

URL = "/api/trainer/progress"


def test_adherence_uses_only_eligible_outcomes():
    outcomes = [{"status": "Completed"}] * 2 + [{"status": "Missed"}] * 4
    assert counts([*outcomes, None, None]) == {
        "scheduled": 8,
        "completed": 2,
        "missed": 4,
        "upcoming": 2,
        "adherence_pct": 33.3,
    }
    assert counts([None])["adherence_pct"] is None


def test_progress_scope_search_and_validation(client):
    c = client
    assert c.get(URL).status_code == 401
    login(c, "adult")
    assert c.get(URL).status_code == 403
    login(c, "admin")
    assert c.get(URL).status_code == 403
    assert (
        c.post(
            "/api/admin/users",
            json={
                "role": "trainer",
                "id": "COACH-02",
                "username": "second",
                "name": "Another Coach",
                "gender": "female",
                "title": "Trainer",
                "credentials": "Qualified",
                "passcode": TEMPORARY,
            },
        ).status_code
        == 201
    )
    finish_onboarding(c, "second")
    assert c.get(URL).json()["choices"] == []
    assert c.get(URL + "?trainee_id=TRN-101").status_code == 404
    assert c.get("/api/trainer/trainees/TRN-101/progress").status_code == 404
    login(c)
    for bad in (
        "period=bad",
        "size=51",
        "page=0",
        "period=custom",
        "period=custom&start=2026-01-02&end=2026-01-01",
        "start=2026-01-01",
    ):
        assert c.get(URL + "?" + bad).status_code == 422
    assert c.get(URL + "?q=%25").json()["trainees"] == []
    data = c.get(URL + "?q=MEMBER").json()
    assert data["summary"]["active"] == data["summary"]["assigned"] == 1
    assert data["trainees"][0]["adherence_pct"] is None
    assert data["trainees"][0]["version_number"] is None
    assert data["history"] == []
    assert not {"email", "username", "password_hash", "restrictions"} & set(
        data["trainees"][0]
    )


def test_json_null_feedback_is_not_pending(client):
    login(client)
    plan = draft(client)
    assert review(client, plan).status_code == 200
    login(client, "adult")
    response = client.post(
        "/api/trainee/workout/log",
        json={"version_id": plan["version_id"], "day_number": 1, "status": "Completed"},
    )
    assert response.status_code == 200
    login(client)
    data = client.get(URL).json()
    assert data["history"][0]["feedback"] is None
    assert data["summary"]["pending"] == data["summary"]["attention"] == 0
    assert data["trainees"][0]["pending"] == 0


def test_progress_calendar_paging_and_review(client):
    c = client
    login(c)
    v = draft(c)
    assert review(c, v).status_code == 200
    today = local_date()
    with Session.begin() as db:
        version = db.get(Version, UUID(v["version_id"]))
        version.approved_at = now() - timedelta(days=14)
        member = db.scalar(select(Plan.trainee_id).where(Plan.id == version.plan_id))
        for i in (7, 14):
            day = today - timedelta(days=i)
            db.add(
                Log(
                    trainee_id=member,
                    plan_version_id=version.id,
                    session_key=f"{member}:{day}",
                    scheduled_date=day,
                    day_number=1,
                    completion_status="Completed",
                    feedback={
                        "difficulty_rating": "optimal",
                        "joint_discomfort": "mild_awareness",
                        "request_alternative": False,
                        "note_category": "completed_as_prescribed",
                    },
                )
            )
    params = {
        "trainee_id": "TRN-101",
        "period": "custom",
        "start": today - timedelta(days=14),
        "end": today + timedelta(days=2),
        "size": 2,
    }
    data = c.get(URL, params=params).json()
    summary = data["summary"]
    assert summary == {
        "assigned": 1,
        "active": 1,
        "attention": 1,
        "scheduled": 8,
        "completed": 2,
        "missed": 4,
        "pending": 2,
        "discomfort": 2,
        "upcoming": 2,
        "adherence_pct": 33.3,
    }
    assert data["trainees"][0]["last_completed"] == str(today - timedelta(days=7))
    assert data["total"] == 6 and len(data["history"]) == 2
    assert data["weekly"][-1]["adherence_pct"] is None
    assert sum(w["completed"] for w in data["weekly"]) == summary["completed"]
    pages = [c.get(URL, params={**params, "page": page}).json() for page in (1, 2, 3)]
    rows = [r for p in pages for r in p["history"]]
    assert len({r["id"] for r in rows}) == 6
    assert all(r["date"] < str(today) and r["exercises"] for r in rows)
    log = next(r for r in rows if r["feedback"])
    assert c.post("/api/trainer/feedback/" + log["id"] + "/review").status_code == 200
    assert c.get(URL + "?period=all").json()["summary"]["pending"] == 1
    assert c.get(URL + "?period=7d").json()["summary"]["completed"] == 0
    assert c.get(URL + "?period=30d").json()["summary"]["adherence_pct"] == 33.3
    compact = c.get(
        "/api/trainer/dashboard?compact=true&include_catalogue=false"
    ).json()
    assert compact["adherence_pct"] == 33.3 and compact["pending_feedback"] == 1
    assert "sessionLogs" not in compact
    legacy = c.get("/api/trainer/trainees/TRN-101/progress").json()
    for key in ("completed", "missed", "adherence_pct"):
        assert legacy[key] == summary[key]
    # A plan ending on a logged day keeps that log but stops recurrence immediately.
    with Session.begin() as db:
        db.get(Version, UUID(v["version_id"])).ended_at = now() - timedelta(days=7)
    paused = c.get(URL + "?period=all").json()
    assert paused["summary"]["scheduled"] == 4
    assert paused["summary"]["upcoming"] == 0
    assert paused["summary"]["completed"] == 2
