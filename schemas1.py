import unittest

from fastapi.testclient import TestClient

from app import app


class RuntimeCatalogCompatibilityTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.request_data = {
            "trainee_id": "SYNTHETIC-ADULT-01",
            "experience_level": "beginner",
            "goals": ["strength"],
            "restrictions": [],
            "restriction_data_confirmed": True,
            "available_equipment": ["dumbbell"],
            "days_per_week": 1,
            "session_duration_min": 30,
            "completed_exercise_ids": [],
            "adherence_rate": None,
        }
        self.runtime_exercise = {
            "exercise_id": "EX-001",
            "name": "Dumbbell Romanian Deadlift",
            "required_equipment": ["dumbbell"],
            "contraindicated_tags": ["lower_back_injury"],
            "difficulty": "beginner",
            "goal_tags": ["strength"],
            "movement_pattern": "pull",
        }

    def test_runtime_catalog_preserves_supplied_id_and_metadata(self):
        response = self.client.post(
            "/recommend",
            json={**self.request_data, "catalog": [self.runtime_exercise]},
        )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["status"], "SUCCESS")
        exercises = [
            exercise
            for day in body["draft_workout"]["weekly_plan"]
            for exercise in day["exercises"]
        ]
        self.assertTrue(exercises)
        self.assertTrue(
            all(
                exercise["exercise_id"] == "EX-001"
                and exercise["name"] == "Dumbbell Romanian Deadlift"
                for exercise in exercises
            )
        )

    def test_explicitly_empty_runtime_catalog_does_not_fall_back(self):
        response = self.client.post(
            "/recommend", json={**self.request_data, "catalog": []}
        )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["status"], "NO_SUITABLE_EXERCISES")
        self.assertEqual(body["filtered_summary"]["total_catalog"], 0)
        self.assertIsNone(body["draft_workout"])

    def test_runtime_catalog_enforces_equipment_and_lower_back_restriction(self):
        equipment_response = self.client.post(
            "/recommend",
            json={
                **self.request_data,
                "available_equipment": ["bodyweight"],
                "catalog": [self.runtime_exercise],
            },
        )
        self.assertEqual(equipment_response.status_code, 200, equipment_response.text)
        equipment_body = equipment_response.json()
        self.assertEqual(equipment_body["status"], "NO_SUITABLE_EXERCISES")
        self.assertEqual(equipment_body["filtered_summary"]["after_equipment_filter"], 0)

        restriction_response = self.client.post(
            "/recommend",
            json={
                **self.request_data,
                "restrictions": ["lower_back_injury"],
                "catalog": [self.runtime_exercise],
            },
        )
        self.assertEqual(restriction_response.status_code, 200, restriction_response.text)
        restriction_body = restriction_response.json()
        self.assertEqual(restriction_body["status"], "NO_SUITABLE_EXERCISES")
        self.assertEqual(
            restriction_body["filtered_summary"]["after_restriction_filter"], 0
        )

    def test_omitted_catalog_preserves_standalone_seed_behavior(self):
        response = self.client.post("/recommend", json=self.request_data)
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["status"], "SUCCESS")
        self.assertGreater(body["filtered_summary"]["total_catalog"], 1)
        exercises = [
            exercise
            for day in body["draft_workout"]["weekly_plan"]
            for exercise in day["exercises"]
        ]
        self.assertTrue(exercises)
        self.assertTrue(all(not exercise["exercise_id"].startswith("EX-") for exercise in exercises))


if __name__ == "__main__":
    unittest.main()
