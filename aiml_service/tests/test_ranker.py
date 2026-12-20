import unittest

from engine import rank_exercises, score_components, score_exercise


class ExplainableRankerTests(unittest.TestCase):
    def setUp(self):
        self.exercise = {
            "exercise_id": "EX001",
            "name": "Bench Press",
            "difficulty": "beginner",
            "goal_tags": ["hypertrophy", "strength"],
        }

    def test_weighted_score_is_explainable(self):
        components = score_components(
            self.exercise,
            goals=["hypertrophy"],
            experience_level="beginner",
            completed_exercise_ids=["EX001"],
        )
        self.assertEqual(components, {
            "goal_match": 100,
            "difficulty_match": 100,
            "novelty": 50,
            "score": 90,
        })

    def test_partial_goal_match_uses_share_of_requested_goals(self):
        score = score_exercise(
            self.exercise,
            goals=["hypertrophy", "endurance"],
            experience_level="beginner",
            completed_exercise_ids=[],
        )
        self.assertEqual(score, 75)  # 50%*50 + 30%*100 + 20%*100

    def test_difficulty_gap_penalty(self):
        advanced = {**self.exercise, "difficulty": "advanced"}
        components = score_components(
            advanced,
            goals=[],
            experience_level="beginner",
            completed_exercise_ids=[],
        )
        self.assertEqual(components["difficulty_match"], 10)
        self.assertEqual(components["score"], 23)  # round(0 + 3 + 20)

    def test_rank_order_and_score_bounds(self):
        easier_match = {**self.exercise, "exercise_id": "EX002", "goal_tags": []}
        ranked = rank_exercises(
            [easier_match, self.exercise],
            goals=["hypertrophy"],
            experience_level="beginner",
            completed_exercise_ids=[],
        )
        self.assertEqual(ranked[0]["exercise_id"], "EX001")
        self.assertTrue(all(0 <= item["score"] <= 100 for item in ranked))
        self.assertIn("score_components", ranked[0])

    def test_tied_scores_keep_input_order(self):
        first = {**self.exercise, "exercise_id": "EX010"}
        second = {**self.exercise, "exercise_id": "EX011"}
        ranked = rank_exercises(
            [first, second],
            goals=["hypertrophy"],
            experience_level="beginner",
            completed_exercise_ids=[],
        )
        self.assertEqual([item["exercise_id"] for item in ranked], ["EX010", "EX011"])


if __name__ == "__main__":
    unittest.main()
