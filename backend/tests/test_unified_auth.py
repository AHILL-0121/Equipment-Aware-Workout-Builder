"""Exercise real password rotation, refresh and authorization on the guarded test DB."""

from concurrent.futures import ThreadPoolExecutor
from secrets import token_urlsafe

import pytest
from conftest import PASSWORD, TEMPORARY, login
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.session import Session
from app.main import app
from app.models import User

LOGIN = "/api/auth/login"
USERS = "/api/admin/users"
CHANGE = "/api/auth/change-password"
HEADERS = {"X-CoachPlan": "1"}


def trainer(number):
    return dict(
        id=f"LOCAL-{number}", role="trainer", name="Local Coach", gender="female",
        username=f"test.coach{number}", password=TEMPORARY,
        title="Coach", credentials="Qualified",
    )


@pytest.mark.parametrize("name,role,prefix", [
    ("admin", "admin", "ADM"),
    ("coach", "trainer", "TRAINER"),
    ("adult", "trainee", "TRAINEE"),
])
def test_both_identifiers_and_database_role(client, name, role, prefix):
    identity = login(client, " " + name.upper() + " ")
    code = identity["user_code"]
    assert code.startswith(prefix) and code[len(prefix):].isdigit()
    assert identity["role"] == role and not identity["must_change_password"]
    assert client.post("/api/auth/logout").is_success
    assert login(client, code.lower()) == identity
    errors = [
        client.post(LOGIN, json=dict(username=key, password=pw))
        for key, pw in [(code, "incorrect"), ("nonexistent", PASSWORD)]
    ]
    assert all(r.status_code == 401 for r in errors)
    assert errors[0].json() == errors[1].json()


def test_temporary_sessions_and_password_change(seeded):
    admin = seeded
    login(admin, "admin")
    body = trainer(1)
    assert admin.post(USERS, json={**body, "must_change_password": False}).status_code == 422
    created = admin.post(USERS, json=body)
    assert created.status_code == 201
    assert TEMPORARY not in created.text and "password_hash" not in created.text
    code = created.json()["user_code"]
    with Session() as db:
        user = db.scalar(select(User).where(User.user_code == code))
        assert user.must_change_password and user.password_hash.startswith("$argon2id$")
    with TestClient(app, headers=HEADERS) as c, TestClient(app, headers=HEADERS) as other:
        credentials = dict(username=code.lower(), password=TEMPORARY)
        for client in (c, other):
            r = client.post(LOGIN + "?include_overview=true", json=credentials)
            assert r.status_code == 200 and r.json()["must_change_password"]
            assert "overview" not in r.json() and TEMPORARY not in r.text
        assert c.post("/api/auth/session").json()["must_change_password"]
        assert c.post("/api/auth/refresh").json()["must_change_password"]
        old = dict(c.cookies)
        for path in [
            "/trainer/dashboard", "/trainer/progress", "/trainer/trainees",
            "/admin/dashboard", "/trainee/dashboard", "/equipment", "/exercises",
        ]:
            assert c.get("/api" + path).status_code == 403, path
        for path in ["/workouts/generate", "/workouts/plan/approve", "/admin/users"]:
            assert c.post("/api" + path, json={}).status_code == 403
        assert c.patch("/api/equipment/item", json={}).status_code == 403
        new = token_urlsafe(22)
        valid = dict(current_password=TEMPORARY, new_password=new, confirm_password=new)
        for invalid in [
            {"current_password": "incorrect"}, {"new_password": "short"},
            {"confirm_password": "mismatch"}, {"confirm_password": None},
            {"new_password": TEMPORARY, "confirm_password": TEMPORARY},
        ]:
            r = c.post(CHANGE, json={**valid, **invalid})
            assert r.status_code in (400, 422)
            assert new not in r.text and TEMPORARY not in r.text
        assert c.get("/api/trainer/dashboard").status_code == 403
        changed = c.post(CHANGE, json=valid)
        assert changed.status_code == 200 and not changed.json()["must_change_password"]
        assert c.get("/api/trainer/dashboard").is_success
        assert c.get("/api/admin/dashboard").status_code == 403
        assert c.get("/api/trainee/dashboard").status_code == 403
        with TestClient(app, cookies=old, headers=HEADERS) as stale:
            for client in (stale, other):
                assert client.get("/api/auth/me").status_code == 401
                assert client.post("/api/auth/refresh").status_code == 401
        assert c.post("/api/auth/logout").is_success
        assert c.post(LOGIN, json=credentials).status_code == 401
        assert c.post(LOGIN, json={**credentials, "password": new}).is_success
        assert not c.post("/api/auth/refresh").json()["must_change_password"]


def test_reset_and_deactivation(client):
    login(client, "admin")
    with TestClient(app, headers=HEADERS) as c:
        user = login(c, "adult")
        path = USERS + "/" + user["userId"]
        reset = token_urlsafe(23)
        assert client.patch(path, json={"new_password": reset}).is_success
        assert c.get("/api/trainee/dashboard").status_code == 401
        assert c.post("/api/auth/refresh").status_code == 401
        auth = dict(username=user["user_code"], password=reset)
        assert c.post(LOGIN, json=auth).json()["must_change_password"]
        assert c.get("/api/trainee/dashboard").status_code == 403
        assert c.post("/api/trainee/workout/log", json={}).status_code == 403
        assert client.patch(path, json={"is_active": False}).is_success
        assert c.post(LOGIN, json=auth).status_code == 401
        assert c.post("/api/auth/refresh").status_code == 401


def test_concurrent_creation_and_retired_ids(seeded):
    login(seeded, "admin")

    def submit(i):
        with TestClient(app, cookies=dict(seeded.cookies), headers=HEADERS) as c:
            r = c.post(USERS, json=trainer(i))
            assert r.status_code == 201
            return r.json()["user_code"]

    with ThreadPoolExecutor(max_workers=4) as pool:
        codes = list(pool.map(submit, range(4)))
    assert len(set(codes)) == 4
    assert seeded.delete(USERS + "/LOCAL-0").is_success
    assert seeded.patch(USERS + "/LOCAL-1", json={"is_active": False}).is_success
    assert submit(4) not in codes
    for username in (codes[0].lower(), "TRAINEE99999", "ADM101"):
        assert seeded.post(USERS, json={**trainer(6), "username": username}).status_code == 409
        assert seeded.patch(USERS + "/LOCAL-2", json={"username": username}).status_code == 409
    result = seeded.get("/api/admin/roster", params={"q": codes[2].lower()})
    assert result.json()["items"][0]["user_code"] == codes[2]
