import unittest

from fastapi.testclient import TestClient

from app import app
from engine import evaluate_request, hard_filter
from schemas import RecommendationRequest


class HardFilterAndAbstentionTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.base_request = {
            "trainee_id": "T001",
            "experience_level": "beginner",
            "goals": ["hypertrophy"],
            "restrictions": ["knee_injury"],
            "restriction_data_confirmed": True,
            "available_equipment": ["dumbbell", "bodyweight", "bench"],
        }
        self.catalog = [
            {
                "exercise_id": "EX001",
                "name": "Dumbbell Bench Press",
                "required_equipment": ["dumbbell", "bench"],
                "contraindicated_tags": ["shoulder_injury"],
            },
            {
                "exercise_id": "EX002",
                "name": "Goblet Squat",
                "required_equipment": ["dumbbell"],
                "contraindicated_tags": ["knee_injury"],
            },
            {
                "exercise_id": "EX003",
                "name": "Cable Fly",
                "required_equipment": ["cable_machine"],
                "contraindicated_tags": [],
            },
        ]

    def test_abstains_if_restrictions_not_confirmed(self):
        payload = dict(self.base_request, restriction_data_confirmed=False)
        response = self.client.post("/recommend", json=payload)
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result["status"], "ABSTENTION")
        self.assertTrue(result["abstention"])
        self.assertEqual(result["plan_status"], "DRAFT")
        self.assertIsNone(result["draft_workout"])
        self.assertIsNone(result["filtered_summary"])
        self.assertEqual(result["safety_flags"][0]["severity"], "high")

    def test_equipment_filter_requires_all_required_items(self):
        after_equipment, after_restrictions = hard_filter(
            self.catalog,
            available_equipment=["dumbbell"],
            restrictions=[],
        )
        self.assertEqual([item["exercise_id"] for item in after_equipment], ["EX002"])
        self.assertEqual(after_restrictions, after_equipment)

    def test_restriction_filter_removes_matching_contraindication(self):
        after_equipment, after_restrictions = hard_filter(
            self.catalog,
            available_equipment=["dumbbell", "bench"],
            restrictions=["knee_injury"],
        )
        self.assertEqual(len(after_equipment), 2)
        self.assertEqual([item["exercise_id"] for item in after_restrictions], ["EX001"])

    def test_empty_after_filters_returns_no_suitable_contract(self):
        request = RecommendationRequest(**self.base_request)
        result = evaluate_request(
            request,
            catalog=[self.catalog[2]],  # cable machine is not in the available equipment
        )
        self.assertEqual(result["status"], "NO_SUITABLE_EXERCISES")
        self.assertFalse(result["abstention"])
        self.assertIsNone(result["draft_workout"])
        self.assertEqual(result["filtered_summary"]["after_equipment_filter"], 0)
        self.assertEqual(result["filtered_summary"]["selected"], 0)


if __name__ == "__main__":
    unittest.main()
