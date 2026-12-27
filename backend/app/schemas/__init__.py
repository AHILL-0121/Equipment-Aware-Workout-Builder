from enum import StrEnum
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StrictBool,
    StringConstraints,
    field_validator,
)

Code = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{3,48}$")]
Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
]
Username = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^[a-zA-Z0-9_.-]{3,48}$")
]
Password = Annotated[str, Field(min_length=10, max_length=256)]
Gender = Literal["male", "female"]
Days = Annotated[int, Field(strict=True, ge=1, le=7)]


class Level(StrEnum):
    beginner = "beginner"
    intermediate = "intermediate"
    advanced = "advanced"


class Goal(StrEnum):
    hypertrophy = "hypertrophy"
    strength = "strength"
    endurance = "endurance"


class Restriction(StrEnum):
    knee = "knee_injury"
    shoulder = "shoulder_injury"
    back = "lower_back_injury"
    elbow = "elbow_injury"
    wrist = "wrist_injury"


class Gear(StrEnum):
    bodyweight = "bodyweight"
    dumbbell = "dumbbell"
    barbell = "barbell"
    bench = "bench"
    cable_machine = "cable_machine"
    leg_press_machine = "leg_press_machine"
    kettlebell = "kettlebell"
    resistance_band = "resistance_band"


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    @field_validator(
        "restrictions",
        "available_equipment",
        "equipment",
        "contraindications",
        check_fields=False,
    )
    @classmethod
    def distinct(cls, v):
        if v is not None and len(v) != len(set(v)):
            raise ValueError("Remove duplicate selections")
        return v


class Constraints(Input):
    trainee_id: Code
    experience_level: Level
    goals: Goal
    restrictions: list[Restriction]
    restriction_data_confirmed: StrictBool
    available_equipment: list[Gear] = Field(min_length=1)
    days_per_week: Days


class ProfilePatch(Input):
    gender: Gender | None = None
    experience_level: Level | None = None
    goals: Goal | None = None
    restrictions: list[Restriction] | None = None
    restriction_data_confirmed: StrictBool | None = None
    available_equipment: list[Gear] | None = Field(None, min_length=1)
    days_per_week: Days | None = None


class Login(Input):
    username: Username
    password: str = Field(min_length=1, max_length=256, repr=False)
    role: Literal["admin", "trainer", "trainee"] | None = None


class Change(Input):
    current_password: str = Field(min_length=1, max_length=256, repr=False)
    new_password: Password = Field(repr=False)
    confirm_password: str | None = Field(None, max_length=256, repr=False)


class Account(Input):
    name: Label
    username: Username
    email: EmailStr | None = None
    password: Password = Field(validation_alias=AliasChoices("password", "passcode"), repr=False)
    gender: Gender


class NewTrainer(Account):
    role: Literal["trainer"]
    id: Code
    title: Label
    credentials: Label
    facility: Label = "Main floor"


class NewTrainee(Account, Constraints):
    role: Literal["trainee"]
    assigned_trainer_id: Code | None = None


class Assignment(Input):
    trainee_id: Code
    trainer_id: Code


class AccountPatch(ProfilePatch):
    username: Username | None = None
    new_password: Password | None = Field(None, repr=False)
    name: Label | None = None
    email: EmailStr | None = None
    is_active: StrictBool | None = None
    reassign_to: Code | None = None
    title: Label | None = None
    credentials: Label | None = None
    facility: Label | None = None


class InventoryPatch(Input):
    category: Label | None = None
    is_available: StrictBool | None = None
    units_total: int | None = Field(None, gt=0, le=10000, strict=True)
    units_operational: int | None = Field(None, ge=0, le=10000, strict=True)
    zone: Label | None = None
    maintenance_note: str | None = Field(None, max_length=500)


class Inventory(InventoryPatch):
    name: Gear
    category: Label


class Catalogue(Input):
    code: Code
    name: Label
    muscle_group: Label
    experience_level: Level
    contraindications: list[Restriction]
    equipment: list[Gear] = Field(min_length=1)
    is_verified: StrictBool
    source_note: Label
    movement_pattern: Label = "General"
    coaching_cue: str = Field("", max_length=500)
    safe_regression: str = Field("", max_length=160)
    default_sets: int = Field(3, ge=1, le=20, strict=True)
    default_reps: Label = "8-10"
    default_rpe: float = Field(7, ge=1, le=10, strict=True)
    default_rest_seconds: int = Field(60, ge=0, le=900, strict=True)


class Prescription(Input):
    exercise_id: Code
    sets: int = Field(ge=1, le=20, strict=True)
    reps: Label
    rpe: float = Field(ge=1, le=10, strict=True)
    rest_seconds: int = Field(ge=0, le=900, strict=True)


class Day(Input):
    day_number: Days
    day_label: Label = "Training"
    focus: Label = "Training"
    estimated_minutes: int = Field(30, ge=1, le=300, strict=True)
    exercises: list[Prescription] = Field(min_length=1, max_length=40)


class Exclusion(Input):
    exercise_name: Label
    reason_type: Literal["restriction", "equipment"]
    triggered_by: Label
    replacement_used: Label


class Schedule(Input):
    days: list[Day] = Field(min_length=1, max_length=7)
    rationale: str = Field(min_length=1, max_length=3000)
    safety_flags: list[Label] = Field(default_factory=list, max_length=50)
    exclusions: list[Exclusion] = Field(default_factory=list, max_length=100)


class Recommendation(Schedule):
    status: Literal["success"]


class Abstention(Input):
    status: Literal["abstained"]
    missing_information: list[Label] = Field(min_length=1, max_length=20)


class Manual(Input):
    trainee_id: Code
    schedule: Schedule


class Edit(Input):
    version_id: UUID
    days: list[Day] = Field(min_length=1, max_length=7)


class Decision(Input):
    version_id: UUID
    reason: Label | None = None


class Feedback(Input):
    difficulty_rating: Literal["too_easy", "optimal", "too_taxing"]
    joint_discomfort: Literal["none", "mild_awareness", "discomfort_reported"]
    request_alternative: StrictBool
    note_category: Literal[
        "completed_as_prescribed",
        "equipment_busy_substituted",
        "fatigue_modified",
        "joint_pain_flag",
    ]


class LogRequest(Input):
    version_id: UUID
    day_number: Days
    status: Literal["Completed", "Missed"]
    feedback: Feedback | None = None


class FeedbackRequest(Input):
    log_id: UUID
    feedback: Feedback
