"use client";

import { useState } from "react";
import { z } from "zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Check,
  ShieldAlert,
  UserPlus,
  X,
} from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import {
  ATHLETIC_EASE,
  PersonaAvatar,
  TactileButton,
} from "@/components/motion/MotionPrimitives";
import { getProfileImage } from "@/lib/media";
import {
  AdminCreateTraineeSchema,
  AdminCreateTraineeValues,
  AdminCreateTrainerSchema,
  AdminCreateTrainerValues,
  DAYS_PER_WEEK_OPTIONS,
  EQUIPMENT_LABELS,
  EQUIPMENT_TYPES,
  EXPERIENCE_LABELS,
  EXPERIENCE_LEVELS,
  EquipmentType,
  GENDERS,
  GENDER_LABELS,
  GOAL_LABELS,
  GOALS,
  InjuryRestriction,
  ManagedAccount,
  RESTRICTION_LABELS,
  RESTRICTIONS,
} from "@/lib/schemas";

export function AdminCreateAccountModal({
  open,
  choices,
  account,
  onClose,
}: {
  open: boolean;
  choices: import("@/lib/adminQueries").Choices;
  account?: ManagedAccount;
  onClose: () => void;
}) {
  const { mutate, createTrainerAccount, createTraineeAccount } = useCoachPlan();

  const [targetRole, setTargetRole] = useState<"trainer" | "trainee">(
    account?.role ?? "trainee",
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const coach = account?.role === "trainer" ? account : undefined;
  const member = account?.role === "trainee" ? account : undefined;
  const trainers = choices.coaches;
  const [reveal, setReveal] = useState(false);
  const shared = {
    name: account?.name ?? "",
    username: account?.username ?? "",
    email: account?.email ?? "",
    gender: account?.gender ?? "female",
    passcode: "",
  };
  const trainerForm = useForm<AdminCreateTrainerValues>({
    resolver: zodResolver(
      coach
        ? AdminCreateTrainerSchema.extend({
            passcode: AdminCreateTrainerSchema.shape.passcode.or(z.literal("")),
          })
        : AdminCreateTrainerSchema,
    ),
    defaultValues: {
      ...shared,
      id: coach?.id ?? choices.trainerId,
      title: coach?.title ?? "",
      credentials: coach?.credentials ?? "",
      facility: coach?.facility ?? "",
    },
  });

  const traineeForm = useForm<AdminCreateTraineeValues>({
    resolver: zodResolver(
      member
        ? AdminCreateTraineeSchema.extend({
            passcode: AdminCreateTraineeSchema.shape.passcode.or(z.literal("")),
          })
        : AdminCreateTraineeSchema,
    ),
    defaultValues: {
      ...shared,
      trainee_id: member?.trainee_id ?? choices.traineeId,
      assigned_trainer_id: member?.assigned_trainer_id ?? "",
      experience_level: member?.experience_level ?? "beginner",
      goals: member?.goals ?? "hypertrophy",
      restrictions: member?.restrictions ?? [],
      restriction_data_confirmed: member?.restriction_data_confirmed ?? false,
      available_equipment: member?.available_equipment ?? ["bodyweight"],
      days_per_week: member?.days_per_week ?? 3,
    },
  });

  const trainerGender = useWatch({
    control: trainerForm.control,
    name: "gender",
  });
  const trainerName = useWatch({
    control: trainerForm.control,
    name: "name",
  });

  const traineeGender = useWatch({
    control: traineeForm.control,
    name: "gender",
  });
  const traineeName = useWatch({
    control: traineeForm.control,
    name: "name",
  });

  async function save(
    values: AdminCreateTrainerValues | AdminCreateTraineeValues,
  ) {
    if (!account) {
      return "id" in values
        ? createTrainerAccount(values)
        : createTraineeAccount(values);
    }
    const { email, passcode, ...fields } = values;
    const patch = {
      ...fields,
      email: email || null,
      new_password: passcode || undefined,
      id: undefined,
      trainee_id: undefined,
      assigned_trainer_id: undefined,
      facility: "facility" in fields ? fields.facility || undefined : undefined,
    };
    const code = account.role === "trainer" ? account.id : account.trainee_id;
    return mutate(
      "/admin/users/" + code,
      "PATCH",
      patch,
      passcode
        ? "Temporary password set. Sign-in requires a new password."
        : "Account updated",
    );
  }

  async function handleSubmit(
    values: AdminCreateTrainerValues | AdminCreateTraineeValues,
  ) {
    setServerError(null);
    setSubmitting(true);
    const res = await save(values);
    setSubmitting(false);
    if (!res.ok) setServerError(res.error ?? "Unable to save account.");
    else onClose();
  }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: ATHLETIC_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!submitting) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: ATHLETIC_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto panel p-4 sm:p-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
              <div className="flex items-center gap-3">
                <PersonaAvatar
                  src={getProfileImage(
                    targetRole,
                    targetRole === "trainer"
                      ? (trainerGender ?? "female")
                      : (traineeGender ?? "female"),
                  )}
                  alt="New account preview"
                  initials={
                    (targetRole === "trainer" ? trainerName : traineeName)
                      ?.slice(0, 2)
                      .toUpperCase() || (targetRole === "trainer" ? "TR" : "ME")
                  }
                  fallbackTag={targetRole === "trainer" ? "TRAINER" : "TRAINEE"}
                  size="md"
                  accent="emerald"
                />
                <div>
                  <span className="eyebrow">
                    Account details
                  </span>
                  <h2 className="text-lg font-bold text-ink">
                    {account
                      ? "Edit " + targetRole + " account"
                      : "Create account"}
                  </h2>
                  <p className="mt-1 text-xs text-secondary-text">
                    {account ? "User ID " + account.user_code + ". " : "A sign-in ID is generated when you save. "}
                    Temporary passwords must be changed at sign-in.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                aria-label="Close modal"
                className="rounded-md p-1.5 text-secondary-text hover:bg-canvas hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Role Selector Tabs */}
            {!account && (
              <div className="mt-4 grid grid-cols-2 gap-1 rounded-md border border-hairline bg-canvas p-1">
                {(["trainee", "trainer"] as const).map((r) => {
                  const active = targetRole === r;
                  return (
                    <button
                      key={r}
                      aria-pressed={active}
                      type="button"
                      onClick={() => {
                        setTargetRole(r);
                        setReveal(false);
                        setServerError(null);
                      }}
                      className={`relative rounded-md py-2 text-xs font-bold transition-colors ${
                        active
                          ? "text-white"
                          : "text-secondary-text hover:text-ink"
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="admin-create-role-pill"
                          transition={{ duration: 0.18, ease: ATHLETIC_EASE }}
                          className="absolute inset-0 rounded-md bg-ink"
                        />
                      ) : null}
                      <span className="relative z-10 text-sm">
                        Create {r}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {serverError ? (
              <div
                role="alert"
                className="mt-4 flex items-center gap-2 rounded-md border border-status-alert/35 bg-alert-soft px-3.5 py-2.5 text-xs font-medium text-status-alert"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{serverError}</span>
              </div>
            ) : null}

            {/* Trainer Creation Form */}
            {targetRole === "trainer" ? (
              <form
                key="trainer"
                onSubmit={trainerForm.handleSubmit(handleSubmit, (errors) =>
                  setServerError(
                    Object.values(errors)[0]?.message ??
                      "Check the form fields",
                  ),
                )}
                className="mt-5 space-y-4"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="trainerForm-id"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Trainer profile ID
                    </label>
                    <input
                      id="trainerForm-id"
                      type="text"
                      readOnly={!!account}
                      {...trainerForm.register("id")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface"
                    />
                    {trainerForm.formState.errors.id ? (
                      <p className="mt-1 text-xs text-status-alert">
                        {trainerForm.formState.errors.id.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-gender"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Gender
                    </label>
                    <select
                      id="trainerForm-gender"
                      {...trainerForm.register("gender")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface"
                    >
                      {GENDERS.map((g) => (
                        <option key={g} value={g}>
                          {GENDER_LABELS[g]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-name"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Full name
                    </label>
                    <input
                      id="trainerForm-name"
                      type="text"
                      placeholder="e.g. Priya Kulkarni"
                      {...trainerForm.register("name")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                    {trainerForm.formState.errors.name ? (
                      <p className="mt-1 text-xs text-status-alert">
                        {trainerForm.formState.errors.name.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-username"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Username
                    </label>
                    <input
                      id="trainerForm-username"
                      type="text"
                      autoComplete="off"
                      placeholder="Enter a unique username"
                      {...trainerForm.register("username")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                    {trainerForm.formState.errors.username ? (
                      <p className="mt-1 text-xs text-status-alert">
                        {trainerForm.formState.errors.username.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-email"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Email (optional)
                    </label>
                    <input
                      id="trainerForm-email"
                      type="email"
                      placeholder="Optional contact email"
                      {...trainerForm.register("email")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                    {trainerForm.formState.errors.email ? (
                      <p className="mt-1 text-xs text-status-alert">
                        {trainerForm.formState.errors.email.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-title"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Specialization or job title
                    </label>
                    <input
                      id="trainerForm-title"
                      type="text"
                      {...trainerForm.register("title")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-credentials"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Qualification
                    </label>
                    <input
                      id="trainerForm-credentials"
                      type="text"
                      {...trainerForm.register("credentials")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-facility"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Facility Zone (optional)
                    </label>
                    <input
                      id="trainerForm-facility"
                      type="text"
                      {...trainerForm.register("facility")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="trainerForm-passcode"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      {account
                        ? "New temporary password (blank keeps current)"
                        : "Temporary password (10+ characters)"}
                    </label>
                    <div className="relative">
                      <input
                        id="trainerForm-passcode"
                        type={reveal ? "text" : "password"}
                        minLength={10}
                        maxLength={256}
                        required={!account}
                        autoComplete="new-password"
                        {...trainerForm.register("passcode")}
                        className="mt-1 w-full !pr-12 rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                      />
                      <button
                        aria-label={reveal ? "Hide password" : "Show password"}
                        aria-pressed={reveal}
                        className="absolute inset-y-0 right-0 px-3 text-brand"
                        type="button"
                        onClick={() => setReveal(!reveal)}
                      >
                        {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 border-t border-hairline pt-4">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md border border-hairline px-4 py-2 text-xs font-semibold text-secondary-text hover:bg-canvas"
                  >
                    Cancel
                  </button>
                  <TactileButton
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-hover"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>
                      {submitting
                        ? "Saving…"
                        : account
                          ? "Save changes"
                          : "Create Trainer"}
                    </span>
                  </TactileButton>
                </div>
              </form>
            ) : (
              /* Trainee Creation Form with Exact Constraint Enums */
              <form
                key="trainee"
                onSubmit={traineeForm.handleSubmit(handleSubmit, (errors) =>
                  setServerError(
                    Object.values(errors)[0]?.message ??
                      "Check the form fields",
                  ),
                )}
                className="mt-5 space-y-4"
              >
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="traineeForm-trainee_id"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Trainee profile ID
                    </label>
                    <input
                      id="traineeForm-trainee_id"
                      type="text"
                      readOnly={!!account}
                      {...traineeForm.register("trainee_id")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-gender"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Gender
                    </label>
                    <select
                      id="traineeForm-gender"
                      {...traineeForm.register("gender")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface"
                    >
                      {GENDERS.map((g) => (
                        <option key={g} value={g}>
                          {GENDER_LABELS[g]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-name"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Full name
                    </label>
                    <input
                      id="traineeForm-name"
                      type="text"
                      placeholder="e.g. Siddharth Iyer"
                      {...traineeForm.register("name")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                    {traineeForm.formState.errors.name ? (
                      <p className="mt-1 text-xs text-status-alert">
                        {traineeForm.formState.errors.name.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-username"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Username
                    </label>
                    <input
                      id="traineeForm-username"
                      type="text"
                      autoComplete="off"
                      placeholder="Enter a unique username"
                      {...traineeForm.register("username")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                    {traineeForm.formState.errors.username ? (
                      <p className="mt-1 text-xs text-status-alert">
                        {traineeForm.formState.errors.username.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-email"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Email (optional)
                    </label>
                    <input
                      id="traineeForm-email"
                      type="email"
                      placeholder="Optional contact email"
                      {...traineeForm.register("email")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                    />
                    {traineeForm.formState.errors.email ? (
                      <p className="mt-1 text-xs text-status-alert">
                        {traineeForm.formState.errors.email.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-assigned_trainer_id"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Assigned trainer (optional)
                    </label>
                    <select
                      id="traineeForm-assigned_trainer_id"
                      disabled={!!account}
                      {...traineeForm.register("assigned_trainer_id")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold text-ink focus:border-brand focus:bg-surface"
                    >
                      <option value="">Unassigned</option>
                      {trainers.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.name} ({tr.id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-passcode"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      {account
                        ? "New temporary password (blank keeps current)"
                        : "Temporary password (10+ characters)"}
                    </label>
                    <div className="relative">
                      <input
                        id="traineeForm-passcode"
                        type={reveal ? "text" : "password"}
                        minLength={10}
                        maxLength={256}
                        required={!account}
                        autoComplete="new-password"
                        {...traineeForm.register("passcode")}
                        className="mt-1 w-full !pr-12 rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm text-ink focus:border-brand focus:bg-surface"
                      />
                      <button
                        aria-label={reveal ? "Hide password" : "Show password"}
                        aria-pressed={reveal}
                        className="absolute inset-y-0 right-0 px-3 text-brand"
                        type="button"
                        onClick={() => setReveal(!reveal)}
                      >
                        {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[1fr_1.2fr_1fr]">
                  <div>
                    <label
                      htmlFor="traineeForm-experience_level"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Experience level
                    </label>
                    <select
                      id="traineeForm-experience_level"
                      {...traineeForm.register("experience_level")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold text-ink focus:border-brand"
                    >
                      {EXPERIENCE_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {EXPERIENCE_LABELS[lvl]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-goals"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Fitness goal
                    </label>
                    <select
                      id="traineeForm-goals"
                      {...traineeForm.register("goals")}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold text-ink focus:border-brand"
                    >
                      {GOALS.map((g) => (
                        <option key={g} value={g}>
                          {GOAL_LABELS[g]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="traineeForm-days_per_week"
                      className="block text-[13px] font-semibold text-ink"
                    >
                      Training days per week
                    </label>
                    <select
                      id="traineeForm-days_per_week"
                      {...traineeForm.register("days_per_week", {
                        valueAsNumber: true,
                      })}
                      className="mt-1 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2 text-sm font-semibold tabular-nums text-ink focus:border-brand"
                    >
                      {DAYS_PER_WEEK_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d} {d === 1 ? "day" : "days"} / week
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Multi-select Restrictions */}
                <div>
                  <span className="block text-[13px] font-semibold text-ink">
                    Restrictions
                  </span>
                  <Controller
                    control={traineeForm.control}
                    name="restrictions"
                    render={({ field }) => {
                      const toggleR = (r: InjuryRestriction) => {
                        traineeForm.setValue(
                          "restriction_data_confirmed",
                          false,
                        );
                        const curr = field.value ?? [];
                        field.onChange(
                          curr.includes(r)
                            ? curr.filter((x) => x !== r)
                            : [...curr, r],
                        );
                      };
                      return (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {RESTRICTIONS.map((r) => {
                            const selected = field.value?.includes(r);
                            return (
                              <button
                                key={r}
                                type="button"
                                aria-pressed={!!selected}
                                onClick={() => toggleR(r)}
                                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold ${
                                  selected
                                    ? "border-status-alert bg-alert-soft text-status-alert"
                                    : "border-hairline bg-canvas text-secondary-text"
                                }`}
                              >
                                {selected ? (
                                  <AlertTriangle className="h-3 w-3" />
                                ) : null}
                                {RESTRICTION_LABELS[r]}
                              </button>
                            );
                          })}
                        </div>
                      );
                    }}
                  />
                </div>

                {/* Multi-select Available Equipment */}
                <div>
                  <span className="block text-[13px] font-semibold text-ink">
                    Available equipment
                  </span>
                  <Controller
                    control={traineeForm.control}
                    name="available_equipment"
                    render={({ field }) => {
                      const toggleEq = (eq: EquipmentType) => {
                        const curr = field.value ?? [];
                        field.onChange(
                          curr.includes(eq)
                            ? curr.filter((x) => x !== eq)
                            : [...curr, eq],
                        );
                      };
                      return (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {EQUIPMENT_TYPES.map((eq) => {
                            const selected = field.value?.includes(eq);
                            return (
                              <button
                                key={eq}
                                type="button"
                                aria-pressed={!!selected}
                                onClick={() => toggleEq(eq)}
                                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold ${
                                  selected
                                    ? "border-brand bg-surface-muted text-brand"
                                    : "border-hairline bg-canvas text-secondary-text"
                                }`}
                              >
                                {selected ? (
                                  <Check className="h-3 w-3" />
                                ) : null}
                                {EQUIPMENT_LABELS[eq]}
                              </button>
                            );
                          })}
                        </div>
                      );
                    }}
                  />
                  {traineeForm.formState.errors.available_equipment ? (
                    <p className="mt-1 text-xs text-status-alert">
                      {traineeForm.formState.errors.available_equipment.message}
                    </p>
                  ) : null}
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-hairline bg-canvas px-3 py-2 text-xs font-semibold text-ink">
                  <input
                    type="checkbox"
                    {...traineeForm.register("restriction_data_confirmed")}
                    className="h-4 w-4 rounded accent-brand"
                  />
                  <span>
                    I have confirmed the restrictions with the trainee
                  </span>
                </label>

                <div className="flex justify-end gap-2.5 border-t border-hairline pt-4">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md border border-hairline px-4 py-2 text-xs font-semibold text-secondary-text hover:bg-canvas"
                  >
                    Cancel
                  </button>
                  <TactileButton
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-hover"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>
                      {submitting
                        ? "Saving…"
                        : account
                          ? "Save changes"
                          : "Create Trainee"}
                    </span>
                  </TactileButton>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
