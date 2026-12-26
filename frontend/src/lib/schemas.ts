import { z } from "zod";

/**
 * Exact AI & ML Partner Data Contract Enums
 * Do NOT alter spellings — must match FastAPI / Pydantic & Supabase schemas.
 */

export const EXPERIENCE_LEVELS = [
  "beginner",
  "intermediate",
  "advanced",
] as const;

export const GOALS = ["hypertrophy", "strength", "endurance"] as const;

export const RESTRICTIONS = [
  "knee_injury",
  "shoulder_injury",
  "lower_back_injury",
  "elbow_injury",
  "wrist_injury",
] as const;

export const EQUIPMENT_TYPES = [
  "bodyweight",
  "dumbbell",
  "barbell",
  "bench",
  "cable_machine",
  "leg_press_machine",
  "kettlebell",
  "resistance_band",
] as const;

export const GENDERS = ["female", "male"] as const;
export type Gender = (typeof GENDERS)[number];

export const DAYS_PER_WEEK_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];
export type TrainingGoal = (typeof GOALS)[number];
export type InjuryRestriction = (typeof RESTRICTIONS)[number];
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const TraineeConstraintSchema = z.object({
  trainee_id: z.string().min(1, "Select a trainee ID"),
  experience_level: z.enum(EXPERIENCE_LEVELS),
  goals: z.enum(GOALS),
  restrictions: z.array(z.enum(RESTRICTIONS)),
  restriction_data_confirmed: z.boolean(),
  available_equipment: z
    .array(z.enum(EQUIPMENT_TYPES))
    .min(1, "Select at least one available equipment type"),
  days_per_week: z
    .number()
    .int()
    .min(1, "Minimum 1 day per week")
    .max(7, "Maximum 7 days per week"),
});

export type TraineeConstraintPayload = z.infer<typeof TraineeConstraintSchema>;

export const TraineeIntakeFormSchema = TraineeConstraintSchema.extend({
  gender: z.enum(GENDERS),
});

export type TraineeIntakeFormValues = z.infer<typeof TraineeIntakeFormSchema>;

const username = z
  .string()
  .trim()
  .regex(
    /^[a-zA-Z0-9_.-]{3,48}$/,
    "Use 3–48 letters, numbers, dots, underscores or hyphens",
  );
const accountId = z
  .string()
  .regex(
    /^[a-zA-Z0-9_-]{3,48}$/,
    "Use 3–48 letters, numbers, underscores or hyphens for the ID",
  );

export const AdminCreateTrainerSchema = z.object({
  id: accountId,
  name: z.string().min(2, "Full name is required"),
  username,
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .or(z.literal("")),
  gender: z.enum(GENDERS),
  title: z.string().min(2, "Specialization / role title is required"),
  credentials: z.string().min(2, "Credentials label is required"),
  facility: z.string().trim().max(160),
  passcode: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(256),
});

export type AdminCreateTrainerValues = z.infer<typeof AdminCreateTrainerSchema>;

export const AdminCreateTraineeSchema = TraineeConstraintSchema.extend({
  name: z.string().min(2, "Full name is required"),
  username,
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .or(z.literal("")),
  gender: z.enum(GENDERS),
  trainee_id: accountId,
  assigned_trainer_id: z.string(),
  passcode: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(256),
});

export type AdminCreateTraineeValues = z.infer<typeof AdminCreateTraineeSchema>;

export const UserRoleSchema = z.enum(["trainer", "trainee", "admin"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const LoginFormSchema = z.object({
  username,
  password: z.string().min(1, "Enter your password").max(256),
});

export type LoginFormValues = z.infer<typeof LoginFormSchema>;

export const SessionFeedbackSchema = z.object({
  difficulty_rating: z.enum(["too_easy", "optimal", "too_taxing"]),
  joint_discomfort: z.enum(["none", "mild_awareness", "discomfort_reported"]),
  request_alternative: z.boolean(),
  note_category: z.enum([
    "completed_as_prescribed",
    "equipment_busy_substituted",
    "fatigue_modified",
    "joint_pain_flag",
  ]),
});

export type SessionFeedbackPayload = z.infer<typeof SessionFeedbackSchema>;

// Human-readable label maps (UI presentation only; payloads keep exact enum keys)
export const GENDER_LABELS: Record<Gender, string> = {
  female: "Female",
  male: "Male",
};

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  beginner: "Beginner (0–12 mos)",
  intermediate: "Intermediate (1–3 yrs)",
  advanced: "Advanced (3+ yrs)",
};

export const GOAL_LABELS: Record<TrainingGoal, string> = {
  hypertrophy: "Hypertrophy (Muscle Growth)",
  strength: "Strength (Max Force)",
  endurance: "Endurance (Work Capacity)",
};

export const RESTRICTION_LABELS: Record<InjuryRestriction, string> = {
  knee_injury: "Knee Injury",
  shoulder_injury: "Shoulder Injury",
  lower_back_injury: "Lower Back Injury",
  elbow_injury: "Elbow Injury",
  wrist_injury: "Wrist Injury",
};

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  bodyweight: "Bodyweight",
  dumbbell: "Dumbbell",
  barbell: "Barbell",
  bench: "Bench",
  cable_machine: "Cable Machine",
  leg_press_machine: "Leg Press Machine",
  kettlebell: "Kettlebell",
  resistance_band: "Resistance Band",
};

// Domain types for builder, catalog, sessions, and audit trail
export type SafetyTag = "verified_safe" | "adjusted_range";
export type PlanStatus =
  | "DRAFT"
  | "ACTIVE"
  | "REVISION_REQUESTED"
  | "REJECTED"
  | "PAUSED"
  | "RETIRED"
  | "SUPERSEDED";

export interface PlannedExercise {
  id: string;
  exercise_id: string;
  name: string;
  muscle_group: string;
  equipment: EquipmentType;
  equipment_types: EquipmentType[];
  sets: number;
  reps: string;
  rpe: number;
  rest_seconds: number;
  safety_tag: SafetyTag;
  safety_note: string;
  safe_alternative_name: string;
  safe_alternative_equipment: EquipmentType;
}

export interface WorkoutDay {
  day_number: number;
  day_label: string;
  focus: string;
  estimated_minutes: number;
  exercises: PlannedExercise[];
}

export interface SafetyAuditExclusion {
  exercise_name: string;
  reason_type: "restriction" | "equipment";
  triggered_by: string;
  replacement_used: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actor_role: UserRole;
  action: string;
  entity_id: string;
  version: string;
  summary: string;
}

export interface WorkoutPlan {
  version_id: string;
  source: string;
  safety_flags: string[];
  pause_reason: string | null;
  id: string;
  trainee_id: string;
  version: string;
  status: PlanStatus;
  created_at: string;
  approved_at: string | null;
  approved_by: string | null;
  revision_reason: string | null;
  ai_rationale: string;
  exclusions: SafetyAuditExclusion[];
  days: WorkoutDay[];
}

export interface TraineeProfile extends TraineeConstraintPayload {
  name: string;
  username: string;
  user_code: string;
  is_active: boolean;
  email: string | null;
  gender: Gender;
  initials: string;
  role: "trainee";
  assigned_trainer_id: string | null;
  adherence_rate: number | null;
  streak_days: number;
  last_session_date: string | null;
}

export interface TrainerProfile {
  role: "trainer";
  id: string;
  name: string;
  gender: Gender;
  title: string;
  credentials: string;
  initials: string;
  username: string;
  user_code: string;
  is_active: boolean;
  email: string | null;
  active_caseload: number;
  pending_reviews: number;
  facility: string;
}

export type ManagedAccount =
  | Omit<TrainerProfile, "active_caseload" | "pending_reviews">
  | Omit<
      TraineeProfile,
      "adherence_rate" | "streak_days" | "last_session_date"
    >;

export interface ExerciseCatalogItem {
  equipment: EquipmentType[];
  source_note: string;
  id: string;
  name: string;
  movement_pattern: string;
  primary_muscle: string;
  required_equipment: EquipmentType;
  min_experience: ExperienceLevel;
  contraindicated_restrictions: InjuryRestriction[];
  default_sets: number;
  default_reps: string;
  default_rpe: number;
  default_rest_seconds: number;
  coaching_cue: string;
  safe_regression: string;
}

export interface EquipmentInventoryItem {
  category: string;
  id: string;
  type: EquipmentType;
  label: string;
  units_total: number;
  units_operational: number;
  status: "Available" | "Out of Service";
  zone: string;
  last_inspected: string;
  maintenance_note: string;
}

export interface SessionLogEntry {
  id: string;
  trainee_id: string;
  plan_version: string;
  day_number: number;
  day_label: string;
  date: string;
  status: "Completed" | "Missed";
  completed_exercises: number;
  total_exercises: number;
  feedback?: SessionFeedbackPayload;
  trainer_reviewed: boolean;
}

export interface WeeklyAdherencePoint {
  week: string;
  scheduled: number;
  completed: number;
  missed: number;
  upcoming: number;
  adherence_pct: number | null;
}

export function adherenceLabel(value: number | null) {
  return value === null ? "N/A" : value + "%";
}
