import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import app
from engine import assemble_workout, assign_sets_reps, evaluate_request
from schemas import RecommendationRequest


class WorkoutAssemblerTests(unittest.TestCase):
    def setUp(self):
        self.request_data = {
            "trainee_id": "T002",
            "experience_level": "beginner",
            "goals": ["hypertrophy"],
            "restrictions": [],
            "restriction_data_confirmed": True,
            "available_equipment": ["dumbbell", "bodyweight", "bench"],
            "days_per_week": 3,
            "session_duration_min": 60,
            "completed_exercise_ids": [],
            "adherence_rate": 0.8,
        }
        self.catalog = [
            {"exercise_id": "EX001", "name": "Bench Press", "required_equipment": ["dumbbell", "bench"], "contraindicated_tags": [], "movement_pattern": "push", "difficulty": "beginner", "goal_tags": ["hypertrophy"]},
            {"exercise_id": "EX002", "name": "Dumbbell Row", "required_equipment": ["dumbbell"], "contraindicated_tags": [], "movement_pattern": "pull", "difficulty": "beginner", "goal_tags": ["hypertrophy"]},
            {"exercise_id": "EX003", "name": "Glute Bridge", "required_equipment": ["bodyweight"], "contraindicated_tags": [], "movement_pattern": "legs", "difficulty": "beginner", "goal_tags": ["hypertrophy"]},
            {"exercise_id": "EX004", "name": "Plank", "required_equipment": ["bodyweight"], "contraindicated_tags": [], "movement_pattern": "core", "difficulty": "beginner", "goal_tags": ["endurance"]},
        ]

    def test_goal_prescription_table(self):
        self.assertEqual(assign_sets_reps("beginner", "hypertrophy"), (3, 12, "moderate", 60))
        self.assertEqual(assign_sets_reps("intermediate", "strength"), (5, 5, "high", 120))
        self.assertEqual(assign_sets_reps("advanced", "endurance"), (3, 20, "moderate", 30))

    def test_rationale_and_split_are_included(self):
        req = RecommendationRequest(**self.request_data)
        result = evaluate_request(req, catalog=self.catalog)
        self.assertEqual(result["status"], "SUCCESS")
        self.assertEqual(result["plan_status"], "DRAFT")
        days = result["draft_workout"]["weekly_plan"]
        self.assertEqual([day["focus"] for day in days], ["push", "pull", "legs"])
        self.assertEqual(result["filtered_summary"]["selected"], 4)
        example = days[0]["exercises"][0]
        self.assertEqual(example["sets"], 3)
        self.assertEqual(example["reps"], 12)
        self.assertEqual(example["intensity"], "moderate")
        self.assertIn("equipment [dumbbell, bench] is available", example["rationale"])
        self.assertIn("no restriction conflict was found", example["rationale"])

    def test_low_adherence_reduces_sets_and_intensity(self):
        request_data = dict(self.request_data, adherence_rate=0.3)
        req = RecommendationRequest(**request_data)
        result = evaluate_request(req, catalog=self.catalog)
        self.assertIn("Adherence below 50%", result["adjustment_suggestion"])
        exercises = [e for day in result["draft_workout"]["weekly_plan"] for e in day["exercises"]]
        self.assertTrue(all(e["sets"] == 2 and e["intensity"] == "low" for e in exercises))

    def test_endpoint_returns_success_contract_after_catalog_is_available(self):
        with patch("engine.load_catalog", return_value=self.catalog):
            response = TestClient(app).post("/recommend", json=self.request_data)
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["status"], "SUCCESS")
        self.assertEqual(body["trainee_id"], "T002")
        self.assertEqual(body["plan_status"], "DRAFT")
        self.assertIn("draft_workout", body)
        self.assertIn("filtered_summary", body)


if __name__ == "__main__":
    unittest.main()
