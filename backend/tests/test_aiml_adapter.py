"""Unit & contract tests for the PS16 aiml_service adapter (no PostgreSQL required)."""

import json
import os
import subprocess
import sys
import time
from pathlib import Path
from unittest.mock import Mock, patch

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
AIML_DIR = REPO_ROOT / "aiml_service"

# Ensure backend config can import in isolated environments without a .env file.
os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault(
    "DATABASE_URL", "postgresql://placeholder:placeholder@127.0.0.1:5432/coachplan_test"
)
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-for-aiml-adapter-32chars!")

from fastapi import HTTPException  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.schemas import Abstention, Constraints, Level, Recommendation  # noqa: E402
from app.services import ml_service  # noqa: E402
from app.services.workout_generator import (  # noqa: E402
    EligiblePool,
    ExerciseCandidate,
    _classify_movement_bucket,
    normalize_equipment_set,
)

RAW_SEED = json.loads(
    (BACKEND_DIR / "app" / "db" / "development.json").read_text(encoding="utf-8")
)
LEVELS = list(Level)


def _pool_from_seed(req: Constraints, out_of_service: set[str] | None = None) -> EligiblePool:
    oos = out_of_service or set()
    selected = normalize_equipment_set(req.available_equipment)
    max_lvl = LEVELS.index(req.experience_level)
    restrictions = {r.value for r in req.restrictions}
    pool = EligiblePool(
        unavailable_selected=sorted(g for g in selected if g in oos),
        total_verified_count=len(RAW_SEED),
    )
    for row in RAW_SEED:
        if LEVELS.index(Level(row["experience_level"])) > max_lvl:
            continue
        contras = set(row["contraindications"])
        hits = sorted(restrictions & contras)
        if hits:
            pool.raw_exclusions.append(
                {
                    "exercise_name": row["name"],
                    "reason_type": "restriction",
                    "triggered_by": ", ".join(hits),
                }
            )
            continue
        eq = normalize_equipment_set(row["equipment"])
        missing = sorted(eq - selected)
        down = sorted(g for g in eq if g in oos)
        if missing or down:
            reasons = [
                *missing,
                *(f"{g} (out of service)" for g in down if g not in missing),
            ]
            pool.raw_exclusions.append(
                {
                    "exercise_name": row["name"],
                    "reason_type": "equipment",
                    "triggered_by": ", ".join(reasons),
                }
            )
            continue
        pool.eligible.append(
            ExerciseCandidate(
                code=row["code"],
                name=row["name"],
                muscle_group=row["muscle_group"],
                movement_pattern=row["movement_pattern"],
                experience_level=Level(row["experience_level"]),
                equipment=tuple(sorted(eq)),
                contraindications=tuple(sorted(contras)),
                bucket=_classify_movement_bucket(
                    row["muscle_group"], row["movement_pattern"]
                ),
                default_sets=int(row["default_sets"]),
                default_reps=str(row["default_reps"]),
                default_rpe=float(row["default_rpe"]),
                default_rest_seconds=int(row["default_rest_seconds"]),
            )
        )
    return pool


def test_generic_seven_field_contract_preserved(monkeypatch):
    req = Constraints(
        trainee_id="TRN-101",
        experience_level="beginner",
        goals="strength",
        restrictions=[],
        available_equipment=["dumbbell"],
        days_per_week=1,
        restriction_data_confirmed=True,
    )
    monkeypatch.setattr(settings, "ml_mode", "api")
    monkeypatch.setattr(settings, "ml_adapter", "contract")
    monkeypatch.setattr(settings, "ml_service_url", "https://ml.example.com/generate")
    resp = Mock()
    resp.json.return_value = {
        "status": "abstained",
        "missing_information": ["Need more data"],
    }
    post = Mock(return_value=resp)
    monkeypatch.setattr(ml_service.httpx, "post", post)
    assert ml_service.recommend(req).status == "abstained"
    post.assert_called_once_with(
        settings.ml_service_url, json=req.model_dump(mode="json"), timeout=10
    )
    assert len(post.call_args.kwargs["json"]) == 7


def test_aiml_adapter_rejects_invalid_and_unavailable(monkeypatch):
    req = Constraints(
        trainee_id="TRN-201",
        experience_level="beginner",
        goals="hypertrophy",
        restrictions=["knee_injury"],
        available_equipment=["bodyweight"],
        days_per_week=3,
        restriction_data_confirmed=True,
    )
    pool = _pool_from_seed(req)
    monkeypatch.setattr(settings, "ml_mode", "api")
    monkeypatch.setattr(settings, "ml_adapter", "aiml_service")
    monkeypatch.setattr(settings, "ml_fallback_to_rules", False)
    monkeypatch.setattr(settings, "ml_service_url", "http://127.0.0.1:8099/recommend")

    with pytest.raises(HTTPException) as exc:
        ml_service.generate_plan(req, pool)
    assert exc.value.status_code == 503

    bad = Mock()
    bad.json.return_value = {"status": "SUCCESS", "draft_workout": {"invalid": True}}
    with patch.object(ml_service.httpx, "post", return_value=bad):
        with pytest.raises(HTTPException) as exc2:
            ml_service.generate_plan(req, pool)
        assert exc2.value.status_code == 503


def test_aiml_adapter_out_of_service_raises_409(monkeypatch):
    req = Constraints(
        trainee_id="TRN-202",
        experience_level="beginner",
        goals="strength",
        restrictions=[],
        available_equipment=["dumbbell"],
        days_per_week=3,
        restriction_data_confirmed=True,
    )
    pool = _pool_from_seed(req, out_of_service={"dumbbell"})
    monkeypatch.setattr(settings, "ml_mode", "api")
    monkeypatch.setattr(settings, "ml_adapter", "aiml_service")
    monkeypatch.setattr(settings, "ml_fallback_to_rules", False)
    monkeypatch.setattr(settings, "ml_service_url", "http://127.0.0.1:8001/recommend")

    with pytest.raises(HTTPException) as exc:
        ml_service.generate_plan(req, pool)
    assert exc.value.status_code == 409


def test_aiml_adapter_live_roundtrip(monkeypatch):
    """End-to-end check against the real aiml_service FastAPI app via TestClient."""
    import httpx

    # Import aiml_service in a subprocess-free isolated check using an ephemeral port.
    # Start uvicorn in a subprocess so `app` package names never collide.
    port = 8011
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(port)],
        cwd=str(AIML_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        for _ in range(40):
            try:
                if httpx.get(f"http://127.0.0.1:{port}/health", timeout=1).status_code == 200:
                    break
            except Exception:
                time.sleep(0.2)
        else:
            pytest.skip("Loopback socket unavailable in this environment")

        monkeypatch.setattr(settings, "ml_mode", "api")
        monkeypatch.setattr(settings, "ml_adapter", "aiml_service")
        monkeypatch.setattr(settings, "ml_fallback_to_rules", False)
        monkeypatch.setattr(settings, "ml_service_url", f"http://127.0.0.1:{port}/recommend")

        # Small pool + knee injury (EX-008, EX-011 across 3 days)
        s2 = Constraints(
            trainee_id="TRN-S2",
            experience_level="beginner",
            goals="hypertrophy",
            restrictions=["knee_injury"],
            available_equipment=["bodyweight"],
            days_per_week=3,
            restriction_data_confirmed=True,
        )
        res, src = ml_service.generate_plan(s2, _pool_from_seed(s2))
        assert src == "ML" and isinstance(res, Recommendation)
        assert [len(d.exercises) for d in res.days] == [2, 2, 2]
        assert {e.exercise_id for d in res.days for e in d.exercises} == {"EX-008", "EX-011"}

        # Lower back injury must NEVER include EX-001 (Dumbbell Romanian Deadlift)
        s6 = Constraints(
            trainee_id="TRN-S6",
            experience_level="beginner",
            goals="strength",
            restrictions=["lower_back_injury"],
            available_equipment=["dumbbell", "bench", "bodyweight"],
            days_per_week=3,
            restriction_data_confirmed=True,
        )
        res6, src6 = ml_service.generate_plan(s6, _pool_from_seed(s6))
        assert src6 == "ML" and isinstance(res6, Recommendation)
        codes6 = {e.exercise_id for d in res6.days for e in d.exercises}
        assert "EX-001" not in codes6

        # Empty pool -> clean abstention
        s9 = Constraints(
            trainee_id="TRN-S9",
            experience_level="beginner",
            goals="strength",
            restrictions=["knee_injury"],
            available_equipment=["leg_press_machine"],
            days_per_week=2,
            restriction_data_confirmed=True,
        )
        res9, src9 = ml_service.generate_plan(s9, _pool_from_seed(s9))
        assert src9 == "ML" and isinstance(res9, Abstention)
    finally:
        proc.terminate()
        try:
            proc.communicate(timeout=5)
        except Exception:
            proc.kill()
