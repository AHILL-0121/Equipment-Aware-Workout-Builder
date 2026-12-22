import json
import unittest
from pathlib import Path

from engine import hard_filter, load_catalog


SERVICE_DIR = Path(__file__).resolve().parents[1]


class SeedCatalogTests(unittest.TestCase):
    def test_catalog_contains_at_least_30_valid_unique_exercises(self):
        catalog = load_catalog()
        self.assertGreaterEqual(len(catalog), 30)
        ids = [exercise["exercise_id"] for exercise in catalog]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(all(exercise_id.startswith("EX") for exercise_id in ids))

        equipment_values = {
            "bodyweight", "dumbbell", "barbell", "bench", "cable_machine",
            "leg_press_machine", "kettlebell", "resistance_band",
        }
        restriction_values = {
            "knee_injury", "shoulder_injury", "lower_back_injury",
            "elbow_injury", "wrist_injury",
        }
        patterns = set()
        for exercise in catalog:
            for field in (
                "exercise_id", "name", "required_equipment", "muscle_groups",
                "movement_pattern", "difficulty", "goal_tags", "contraindicated_tags",
            ):
                self.assertIn(field, exercise)
            self.assertTrue(set(exercise["required_equipment"]).issubset(equipment_values))
            self.assertTrue(set(exercise["contraindicated_tags"]).issubset(restriction_values))
            self.assertIn(exercise["difficulty"], {"beginner", "intermediate", "advanced"})
            self.assertTrue(set(exercise["goal_tags"]).issubset({"hypertrophy", "strength", "endurance"}))
            patterns.add(exercise["movement_pattern"])
        self.assertTrue({"push", "pull", "legs", "core"}.issubset(patterns))

    def test_json_is_readable_and_knee_filter_removes_tagged_exercises(self):
        with (SERVICE_DIR / "data" / "exercises.json").open(encoding="utf-8") as catalog_file:
            raw_catalog = json.load(catalog_file)
        _, safe_for_knee_profile = hard_filter(
            raw_catalog,
            available_equipment=["bodyweight", "dumbbell", "barbell", "bench", "cable_machine", "leg_press_machine", "kettlebell", "resistance_band"],
            restrictions=["knee_injury"],
        )
        self.assertTrue(all("knee_injury" not in ex["contraindicated_tags"] for ex in safe_for_knee_profile))
        self.assertLess(len(safe_for_knee_profile), len(raw_catalog))


if __name__ == "__main__":
    unittest.main()
