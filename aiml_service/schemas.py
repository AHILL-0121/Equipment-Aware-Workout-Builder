"""Pydantic models for the locked PS16 AI/ML JSON contract."""
from typing import Any, Literal

from pydantic import BaseModel, Field

Goal = Literal["hypertrophy", "strength", "endurance"]
Equipment = Literal[
    "bodyweight", "dumbbell", "barbell", "bench", "cable_machine",
    "leg_press_machine", "kettlebell", "resistance_band",
]
Restriction = Literal[
    "knee_injury", "shoulder_injury", "lower_back_injury", "elbow_injury", "wrist_injury",
]


class RecommendationRequest(BaseModel):
    trainee_id: str = Field(..., min_length=1)
    experience_level: Literal["beginner", "intermediate", "advanced"]
    goals: list[Goal]
    restrictions: list[Restriction] = Field(default_factory=list)
    restriction_data_confirmed: bool = False
    available_equipment: list[Equipment]
    days_per_week: int = Field(default=3, ge=1, le=7)
    session_duration_min: int = Field(default=60, ge=15, le=180)
    completed_exercise_ids: list[str] = Field(default_factory=list)
    adherence_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    catalog: list[dict[str, Any]] | None = None


class SafetyFlag(BaseModel):
    type: str
    severity: Literal["low", "medium", "high"]
    message: str
    exercise_id: str | None = None


class ExerciseDraft(BaseModel):
    exercise_id: str
    name: str
    sets: int
    reps: int
    intensity: str
    rest_seconds: int
    score: int = Field(..., ge=0, le=100)
    rationale: str


class WorkoutDay(BaseModel):
    day: str
    focus: str
    exercises: list[ExerciseDraft]


class DraftWorkout(BaseModel):
    days_per_week: int
    weekly_plan: list[WorkoutDay]


class FilteredSummary(BaseModel):
    total_catalog: int
    after_equipment_filter: int
    after_restriction_filter: int
    selected: int


class RecommendationResponse(BaseModel):
    status: Literal["SUCCESS", "ABSTENTION", "NO_SUITABLE_EXERCISES"]
    abstention: bool
    trainee_id: str
    plan_status: Literal["DRAFT"]
    safety_flags: list[SafetyFlag]
    adjustment_suggestion: str | None
    draft_workout: DraftWorkout | None
    filtered_summary: FilteredSummary | None
