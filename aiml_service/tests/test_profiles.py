import unittest
from fastapi.testclient import TestClient

from app import app
from engine import load_catalog


class FourProfileAndEdgeCaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.catalog = load_catalog()
        cls.all_equipment = [
            "bodyweight", "dumbbell", "barbell", "bench", "cable_machine",
            "leg_press_machine", "kettlebell", "resistance_band",
        ]

    def base_payload(self):
        return {
            "trainee_id": "PROFILE-TEST",
            "experience_level": "beginner",
            "goals": ["hypertrophy"],
            "restrictions": [],
            "restriction_data_confirmed": True,
            "available_equipment": self.all_equipment,
            "days_per_week": 3,
            "session_duration_min": 60,
            "completed_exercise_ids": [],
            "adherence_rate": None,
        }

    def post(self, payload):
        response = self.client.post("/recommend", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_profile_1_beginner_with_knee_injury(self):
        payload = self.base_payload()
        payload.update({
            "experience_level": "beginner",
            "restrictions": ["knee_injury"],
            "available_equipment": ["dumbbell", "bench", "bodyweight"],
        })
        result = self.post(payload)
        self.assertEqual(result["status"], "SUCCESS")
        blocked_ids = {
            ex["exercise_id"] for ex in self.catalog
            if "knee_injury" in ex["contraindicated_tags"]
        }
        selected_ids = {
            ex["exercise_id"] for day in result["draft_workout"]["weekly_plan"]
            for ex in day["exercises"]
        }
        self.assertTrue(selected_ids.isdisjoint(blocked_ids))
        self.assertEqual(result["plan_status"], "DRAFT")

    def test_profile_2_intermediate_no_restrictions_balanced_three_day_split(self):
        payload = self.base_payload()
        payload.update({
            "experience_level": "intermediate",
            "goals": ["strength", "hypertrophy"],
            "available_equipment": self.all_equipment,
        })
        result = self.post(payload)
        self.assertEqual(result["status"], "SUCCESS")
        days = result["draft_workout"]["weekly_plan"]
        self.assertEqual([day["focus"] for day in days], ["push", "pull", "legs"])
        self.assertTrue(all(day["exercises"] for day in days))
        self.assertEqual(result["draft_workout"]["days_per_week"], 3)

    def test_profile_3_unconfirmed_restrictions_abstains_without_draft(self):
        payload = self.base_payload()
        payload["restriction_data_confirmed"] = False
        result = self.post(payload)
        self.assertEqual(result["status"], "ABSTENTION")
        self.assertTrue(result["abstention"])
        self.assertIsNone(result["draft_workout"])
        self.assertEqual(result["safety_flags"][0]["severity"], "high")

    def test_profile_4_limited_kettlebell_equipment_returns_minimal_valid_draft(self):
        payload = self.base_payload()
        payload["available_equipment"] = ["kettlebell"]
        result = self.post(payload)
        self.assertEqual(result["status"], "SUCCESS")
        self.assertGreater(result["filtered_summary"]["after_equipment_filter"], 0)
        self.assertLess(result["filtered_summary"]["after_equipment_filter"], len(self.catalog))
        self.assertGreater(result["filtered_summary"]["selected"], 0)
        self.assertTrue(all(
            set(ex["required_equipment"]).issubset({"kettlebell"})
            for day in result["draft_workout"]["weekly_plan"]
            for ex in day["exercises"]
            for ex in [next(item for item in self.catalog if item["exercise_id"] == ex["exercise_id"])]
        ))

    def test_empty_goal_list_uses_safe_general_fitness_fallback(self):
        payload = self.base_payload()
        payload["goals"] = []
        result = self.post(payload)
        self.assertEqual(result["status"], "SUCCESS")
        self.assertTrue(result["draft_workout"]["weekly_plan"])
        self.assertTrue(all(
            "general fitness" in exercise["rationale"]
            for day in result["draft_workout"]["weekly_plan"]
            for exercise in day["exercises"]
        ))

    def test_adherence_threshold_is_strictly_below_half(self):
        below = self.base_payload()
        below["adherence_rate"] = 0.49
        adjusted = self.post(below)
        self.assertIsNotNone(adjusted["adjustment_suggestion"])
        below_exercises = [ex for day in adjusted["draft_workout"]["weekly_plan"] for ex in day["exercises"]]
        self.assertTrue(all(ex["intensity"] == "low" for ex in below_exercises))

        at_threshold = self.base_payload()
        at_threshold["adherence_rate"] = 0.5
        unchanged = self.post(at_threshold)
        self.assertIsNone(unchanged["adjustment_suggestion"])

    def test_one_and_seven_days_return_requested_number_of_days(self):
        for days_per_week in (1, 7):
            payload = self.base_payload()
            payload["days_per_week"] = days_per_week
            result = self.post(payload)
            self.assertEqual(len(result["draft_workout"]["weekly_plan"]), days_per_week)

    def test_locked_dropdown_values_and_numeric_bounds_are_validated(self):
        cases = [
            {"available_equipment": ["treadmill"]},
            {"restrictions": ["unknown_condition"]},
            {"goals": ["weight_loss"]},
            {"days_per_week": 0},
            {"session_duration_min": 181},
            {"adherence_rate": 1.1},
        ]
        for change in cases:
            with self.subTest(change=change):
                payload = self.base_payload()
                payload.update(change)
                self.assertEqual(self.client.post("/recommend", json=payload).status_code, 422)


if __name__ == "__main__":
    unittest.main()
