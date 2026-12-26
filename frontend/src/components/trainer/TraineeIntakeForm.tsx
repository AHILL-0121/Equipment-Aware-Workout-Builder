"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { GymLoader } from "@/components/motion/GymLoader";
import {
  ATHLETIC_EASE,
  PersonaAvatar,
  TactileButton,
} from "@/components/motion/MotionPrimitives";
import { exerciseOptions } from "@/lib/adminQueries";
import { describePlanSource, getEligibleExercises } from "@/lib/eligibility";
import { getProfileImage } from "@/lib/media";
import {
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
  RESTRICTION_LABELS,
  RESTRICTIONS,
  TraineeIntakeFormSchema,
  TraineeIntakeFormValues,
} from "@/lib/schemas";

export function TraineeIntakeForm() {
  const router = useRouter();
  const {
    trainees,
    activeTrainee,
    setActiveTraineeId,
    equipmentInventory,
    saveConstraintsAndGenerate,
  } = useCoachPlan();

  const catalogue = useQuery(exerciseOptions);
  const [submitFeedback, setSubmitFeedback] = useState<{
    traineeId: string;
    abstained: boolean;
    error?: boolean;
    source?: string;
    message: string;
  } | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const {
    control,
    register,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<TraineeIntakeFormValues>({
    resolver: zodResolver(TraineeIntakeFormSchema),
    defaultValues: {
      trainee_id: activeTrainee.trainee_id,
      gender: activeTrainee.gender,
      experience_level: activeTrainee.experience_level,
      goals: activeTrainee.goals,
      restrictions: activeTrainee.restrictions,
      restriction_data_confirmed: activeTrainee.restriction_data_confirmed,
      available_equipment: activeTrainee.available_equipment,
      days_per_week: activeTrainee.days_per_week,
    },
  });

  // Keyed by trainee. Default values already cover the initial render.
  const loadedProfile = useRef(activeTrainee);
  useEffect(() => {
    if (isDirty || loadedProfile.current === activeTrainee) return;
    loadedProfile.current = activeTrainee;
    reset({
      trainee_id: activeTrainee.trainee_id,
      gender: activeTrainee.gender,
      experience_level: activeTrainee.experience_level,
      goals: activeTrainee.goals,
      restrictions: activeTrainee.restrictions,
      restriction_data_confirmed: activeTrainee.restriction_data_confirmed,
      available_equipment: activeTrainee.available_equipment,
      days_per_week: activeTrainee.days_per_week,
    });
  }, [activeTrainee, reset, isDirty]);

  const watchedGender = useWatch({
    control,
    name: "gender",
  });
  const watchedConfirmed = useWatch({
    control,
    name: "restriction_data_confirmed",
  });
  const watchedEquipment = useWatch({
    control,
    name: "available_equipment",
  });
  const watchedRestrictions = useWatch({
    control,
    name: "restrictions",
  });
  const watchedExperience = useWatch({
    control,
    name: "experience_level",
  });

  const compatibleExercises = useMemo(() => {
    if (!catalogue.data) return null;
    return getEligibleExercises(catalogue.data, equipmentInventory, {
      experience_level: watchedExperience ?? activeTrainee.experience_level,
      available_equipment: watchedEquipment ?? [],
      restrictions: watchedRestrictions ?? [],
    });
  }, [
    catalogue.data,
    equipmentInventory,
    watchedExperience,
    watchedEquipment,
    watchedRestrictions,
    activeTrainee.experience_level,
  ]);

  const outOfServiceSet = useMemo(
    () =>
      new Set(
        equipmentInventory
          .filter((item) => item.status === "Out of Service")
          .map((item) => item.type),
      ),
    [equipmentInventory],
  );

  const onSubmit = async (data: TraineeIntakeFormValues) => {
    if (isGenerating) return;
    setIsGenerating(true);
    setSubmitFeedback(null);
    try {
      const result = await saveConstraintsAndGenerate(data);
      setSubmitFeedback({
        traineeId: data.trainee_id,
        abstained: result.abstained,
        error: result.error,
        source: result.source,
        message: result.message,
      });
      if (result.ok && !result.abstained && result.plan) {
        router.push("/trainer/builder");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const activeFeedback =
    submitFeedback && submitFeedback.traineeId === activeTrainee.trainee_id
      ? submitFeedback
      : null;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="panel p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-4">
        <div className="flex items-center gap-3.5">
          <PersonaAvatar
            src={getProfileImage(
              "trainee",
              watchedGender ?? activeTrainee.gender,
            )}
            alt={`${activeTrainee.name} profile preview`}
            initials={activeTrainee.initials}
            fallbackTag="TRAINEE"
            size="md"
            accent="emerald"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="eyebrow">
                Training profile
              </span>
              <span className="rounded-md bg-canvas px-2 py-0.5 text-xs text-secondary-text">
                Intake
              </span>
            </div>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-ink">
              {activeTrainee.name} · Training preferences
            </h2>
            <p className="mt-0.5 text-xs text-secondary-text">
              Review these preferences with your trainee before creating a draft.
            </p>
          </div>
        </div>

        <Link
          href="/trainer/builder"
          className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          <span>Open builder</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Explicit AI Abstention Banner when restriction_data_confirmed === false */}
      <AnimatePresence>
        {!watchedConfirmed ? (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: ATHLETIC_EASE }}
            className="mt-4 overflow-hidden"
          >
            <div className="flex items-start gap-3 rounded-md border border-status-alert/35 bg-alert-soft p-4 text-status-alert">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="text-xs leading-relaxed">
                <div className="font-bold">
                  Screening required
                </div>
                <p className="mt-0.5 text-[#991B1B]">
                  Confirm the screening with your trainee and record any
                  restrictions before generating a plan.
                </p>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Primary Dropdown Grid */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <div>
          <label
            htmlFor="intake-trainee-id"
            className="block text-[13px] font-semibold text-ink"
          >
            Trainee
          </label>
          <select
            id="intake-trainee-id"
            {...register("trainee_id", {
              onChange: (e) => setActiveTraineeId(e.target.value),
            })}
            className="mt-1.5 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2.5 text-sm font-medium text-ink focus:border-brand focus:bg-surface"
          >
            {trainees.map((t) => (
              <option key={t.trainee_id} value={t.trainee_id}>
                {t.trainee_id} — {t.name}
              </option>
            ))}
          </select>
          {errors.trainee_id ? (
            <p className="mt-1 text-xs text-status-alert">
              {errors.trainee_id.message}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="intake-gender"
            className="block text-[13px] font-semibold text-ink"
          >
            Gender
          </label>
          <select
            id="intake-gender"
            {...register("gender")}
            className="mt-1.5 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2.5 text-sm font-medium text-ink focus:border-brand focus:bg-surface"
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
            htmlFor="intake-experience"
            className="block text-[13px] font-semibold text-ink"
          >
            Experience level
          </label>
          <select
            id="intake-experience"
            {...register("experience_level")}
            className="mt-1.5 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2.5 text-sm font-medium text-ink focus:border-brand focus:bg-surface"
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
            htmlFor="intake-goals"
            className="block text-[13px] font-semibold text-ink"
          >
            Fitness goal
          </label>
          <select
            id="intake-goals"
            {...register("goals")}
            className="mt-1.5 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2.5 text-sm font-medium text-ink focus:border-brand focus:bg-surface"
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
            htmlFor="intake-days"
            className="block text-[13px] font-semibold text-ink"
          >
            Training days per week
          </label>
          <select
            id="intake-days"
            {...register("days_per_week", { valueAsNumber: true })}
            className="mt-1.5 w-full rounded-md border border-hairline bg-canvas/60 px-3 py-2.5 text-sm font-medium tabular-nums text-ink focus:border-brand focus:bg-surface"
          >
            {DAYS_PER_WEEK_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d} {d === 1 ? "day" : "days"} / week
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Multi-Select Restrictions */}
      <div className="mt-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-ink">
            Restrictions{" "}
            <span className="font-normal text-secondary-text">
              ({watchedRestrictions.length} active)
            </span>
          </span>
        </div>
        <Controller
          control={control}
          name="restrictions"
          render={({ field }) => {
            const toggleRestriction = (val: InjuryRestriction) => {
              const current = field.value ?? [];
              const next = current.includes(val)
                ? current.filter((x) => x !== val)
                : [...current, val];
              setValue("restriction_data_confirmed", false, {
                shouldDirty: true,
              });
              field.onChange(next);
            };
            return (
              <div className="mt-2 flex flex-wrap gap-2">
                {RESTRICTIONS.map((res) => {
                  const selected = field.value?.includes(res);
                  return (
                    <button
                      key={res}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleRestriction(res)}
                      className={`inline-flex items-center gap-1.5 min-h-9 rounded border px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                        selected
                          ? "border-status-alert bg-alert-soft text-status-alert"
                          : "border-hairline bg-canvas text-secondary-text hover:border-brand-hover hover:text-ink"
                      }`}
                    >
                      {selected ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : null}
                      <span>{RESTRICTION_LABELS[res]}</span>
                      <code className="text-xs opacity-75">
                        {res}
                      </code>
                    </button>
                  );
                })}
              </div>
            );
          }}
        />
      </div>

      {/* Multi-Select Available Equipment */}
      <div className="mt-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-ink">
            Available equipment{" "}
            <span className="font-normal text-secondary-text">
              ({watchedEquipment.length} selected)
            </span>
          </span>
        </div>
        <Controller
          control={control}
          name="available_equipment"
          render={({ field }) => {
            const toggleEq = (val: EquipmentType) => {
              const current = field.value ?? [];
              const next = current.includes(val)
                ? current.filter((x) => x !== val)
                : [...current, val];
              field.onChange(next);
            };
            return (
              <div className="mt-2 flex flex-wrap gap-2">
                {EQUIPMENT_TYPES.map((eq) => {
                  const selected = field.value?.includes(eq);
                  const isOut = outOfServiceSet.has(eq);
                  return (
                    <button
                      key={eq}
                      type="button"
                      aria-pressed={!!selected}
                      onClick={() => toggleEq(eq)}
                      className={`inline-flex items-center gap-1.5 min-h-9 rounded border px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                        selected
                          ? isOut
                            ? "border-status-draft bg-draft-soft text-status-draft"
                            : "border-brand bg-surface-muted text-brand"
                          : "border-hairline bg-canvas text-secondary-text hover:border-brand-hover hover:text-ink"
                      }`}
                    >
                      {selected ? <Check className="h-3.5 w-3.5" /> : null}
                      <span>{EQUIPMENT_LABELS[eq]}</span>
                      {isOut ? (
                        <span className="rounded bg-status-draft/15 px-1 py-0.5 text-xs">
                          Out of service
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            );
          }}
        />
        {errors.available_equipment ? (
          <p className="mt-1.5 text-xs text-status-alert">
            {errors.available_equipment.message}
          </p>
        ) : null}
      </div>

      {/* Confirmation Toggle & Submit Footer */}
      {compatibleExercises !== null ? (
        <div
          className={`mt-5 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
            compatibleExercises.length === 0
              ? "border-status-alert/35 bg-alert-soft/60 text-status-alert"
              : compatibleExercises.length < 4
                ? "border-ochre bg-draft-soft/60 text-status-draft"
                : "border-brand/25 bg-surface-muted/50 text-status-active"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {compatibleExercises.length === 0 ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <ShieldCheck className="h-4 w-4 shrink-0" />
            )}
            <span className="tabular-nums">
              {compatibleExercises.length} compatible verified{" "}
              {compatibleExercises.length === 1 ? "exercise" : "exercises"} found
            </span>
          </div>
          <span className="text-xs opacity-90">
            {compatibleExercises.length === 0
              ? "Add available equipment or adjust restrictions before generating."
              : compatibleExercises.length < 4
                ? "Limited pool — draft will safely rotate these movements."
                : "Ready to generate a rule-based or ML draft."}
          </span>
        </div>
      ) : null}

      <div className="mt-4 flex flex-col gap-4 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Controller
          control={control}
          name="restriction_data_confirmed"
          render={({ field }) => (
            <label className="flex cursor-pointer items-center gap-3 py-1">
              <input
                type="checkbox"
                checked={field.value}
                onChange={(e) => field.onChange(e.target.checked)}
                className="h-4 w-4 rounded border-hairline accent-brand"
              />
              <div>
                <div className="text-xs font-semibold text-ink">
                  I reviewed restrictions with this trainee ·{" "}
                  <span
                    className={
                      field.value ? "text-status-active" : "text-status-alert"
                    }
                  >
                    {field.value ? "Confirmed" : "Pending"}
                  </span>
                </div>
                <div className="text-xs text-secondary-text">
                  Required to generate an AI draft
                </div>
              </div>
            </label>
          )}
        />

        <TactileButton
          type="submit"
          disabled={isGenerating}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
        >
          <span>
            {isGenerating
              ? "Generating Draft…"
              : watchedConfirmed
                ? "Save and generate draft"
                : "Save profile only"}
          </span>
        </TactileButton>
      </div>

      <AnimatePresence>
        {activeFeedback ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-xs font-medium ${
              activeFeedback.error
                ? "border-status-alert/35 bg-alert-soft text-status-alert"
                : activeFeedback.abstained
                  ? "border-ochre bg-draft-soft text-status-draft"
                  : "border-brand/25 bg-surface-muted text-status-active"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {activeFeedback.error || activeFeedback.abstained ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{activeFeedback.message}</span>
              {activeFeedback.source ? (
                <span className="rounded-md bg-white/70 px-2 py-0.5 text-xs font-bold text-ink">
                  {describePlanSource(activeFeedback.source).label}
                </span>
              ) : null}
            </div>
            {!activeFeedback.abstained && !activeFeedback.error ? (
              <Link
                href="/trainer/builder"
                className="inline-flex items-center gap-1 rounded-md bg-status-active px-3 py-1.5 font-semibold text-white hover:bg-brand"
              >
                <span>Review Draft in Builder</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      {isGenerating ? <GymLoader /> : null}
    </form>
  );
}
