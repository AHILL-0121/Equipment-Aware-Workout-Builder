"use client";

import { useEffect, useMemo, useState } from "react";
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
  Sparkles,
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

  // Sync form when user switches active trainee
  useEffect(() => {
    if (isDirty) return;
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
      className="rounded-2xl border border-[#E2E0D8] bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E0D8] pb-4">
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
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
                Training profile
              </span>
              <span className="rounded-md bg-[#F7F6F2] px-2 py-0.5 font-mono text-[10px] text-[#525866]">
                Intake
              </span>
            </div>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-[#14181F]">
              {activeTrainee.name} · Training preferences
            </h2>
            <p className="mt-0.5 text-xs text-[#525866]">
              Review the intake with your trainee before creating a draft.
            </p>
          </div>
        </div>

        <Link
          href="/trainer/builder"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-3 py-2 text-xs font-semibold text-[#14181F] hover:bg-[#EAE7DF]"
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
            <div className="flex items-start gap-3 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-[#B91C1C]">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="text-xs leading-relaxed">
                <div className="font-bold uppercase tracking-wide">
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
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label
            htmlFor="intake-trainee-id"
            className="block text-xs font-semibold text-[#14181F]"
          >
            Trainee
          </label>
          <select
            id="intake-trainee-id"
            {...register("trainee_id", {
              onChange: (e) => setActiveTraineeId(e.target.value),
            })}
            className="mt-1.5 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/60 px-3 py-2.5 text-sm font-medium text-[#14181F] outline-none focus:border-[#1B4332] focus:bg-white"
          >
            {trainees.map((t) => (
              <option key={t.trainee_id} value={t.trainee_id}>
                {t.trainee_id} — {t.name}
              </option>
            ))}
          </select>
          {errors.trainee_id ? (
            <p className="mt-1 text-xs text-[#B91C1C]">
              {errors.trainee_id.message}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="intake-gender"
            className="block text-xs font-semibold text-[#14181F]"
          >
            Gender
          </label>
          <select
            id="intake-gender"
            {...register("gender")}
            className="mt-1.5 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/60 px-3 py-2.5 text-sm font-medium text-[#14181F] outline-none focus:border-[#1B4332] focus:bg-white"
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
            className="block text-xs font-semibold text-[#14181F]"
          >
            Experience level
          </label>
          <select
            id="intake-experience"
            {...register("experience_level")}
            className="mt-1.5 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/60 px-3 py-2.5 text-sm font-medium text-[#14181F] outline-none focus:border-[#1B4332] focus:bg-white"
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
            className="block text-xs font-semibold text-[#14181F]"
          >
            Fitness goal
          </label>
          <select
            id="intake-goals"
            {...register("goals")}
            className="mt-1.5 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/60 px-3 py-2.5 text-sm font-medium text-[#14181F] outline-none focus:border-[#1B4332] focus:bg-white"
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
            className="block text-xs font-semibold text-[#14181F]"
          >
            Training days per week
          </label>
          <select
            id="intake-days"
            {...register("days_per_week", { valueAsNumber: true })}
            className="mt-1.5 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/60 px-3 py-2.5 text-sm font-medium tabular-nums text-[#14181F] outline-none focus:border-[#1B4332] focus:bg-white"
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
          <span className="text-xs font-semibold text-[#14181F]">
            Restrictions{" "}
            <span className="font-normal text-[#525866]">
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
                    <motion.button
                      key={res}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{ duration: 0.14, ease: ATHLETIC_EASE }}
                      aria-pressed={selected}
                      onClick={() => toggleRestriction(res)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? "border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C]"
                          : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866] hover:border-[#C9C5B9] hover:text-[#14181F]"
                      }`}
                    >
                      {selected ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : null}
                      <span>{RESTRICTION_LABELS[res]}</span>
                      <code className="font-mono text-[10px] opacity-75">
                        {res}
                      </code>
                    </motion.button>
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
          <span className="text-xs font-semibold text-[#14181F]">
            Available equipment{" "}
            <span className="font-normal text-[#525866]">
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
                    <motion.button
                      key={eq}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{ duration: 0.14, ease: ATHLETIC_EASE }}
                      aria-pressed={!!selected}
                      onClick={() => toggleEq(eq)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? isOut
                            ? "border-[#D97706] bg-[#FEF3C7] text-[#D97706]"
                            : "border-[#1B4332] bg-[#E8F1EC] text-[#1B4332]"
                          : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866] hover:border-[#C9C5B9] hover:text-[#14181F]"
                      }`}
                    >
                      {selected ? <Check className="h-3.5 w-3.5" /> : null}
                      <span>{EQUIPMENT_LABELS[eq]}</span>
                      {isOut ? (
                        <span className="rounded bg-[#D97706]/15 px-1 py-0.5 font-mono text-[10px]">
                          Out of Service
                        </span>
                      ) : null}
                    </motion.button>
                  );
                })}
              </div>
            );
          }}
        />
        {errors.available_equipment ? (
          <p className="mt-1.5 text-xs text-[#B91C1C]">
            {errors.available_equipment.message}
          </p>
        ) : null}
      </div>

      {/* Confirmation Toggle & Submit Footer */}
      {compatibleExercises !== null ? (
        <div
          className={`mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            compatibleExercises.length === 0
              ? "border-[#FCA5A5] bg-[#FEE2E2]/60 text-[#B91C1C]"
              : compatibleExercises.length < 4
                ? "border-[#FCD34D] bg-[#FEF3C7]/60 text-[#92400E]"
                : "border-[#BBF7D0] bg-[#DCFCE7]/50 text-[#15803D]"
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
          <span className="text-[11px] opacity-90">
            {compatibleExercises.length === 0
              ? "Add available equipment or adjust restrictions before generating."
              : compatibleExercises.length < 4
                ? "Limited pool — draft will safely rotate these movements."
                : "Ready for safe rule-based or ML draft generation."}
          </span>
        </div>
      ) : null}

      <div className="mt-4 flex flex-col gap-4 border-t border-[#E2E0D8] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Controller
          control={control}
          name="restriction_data_confirmed"
          render={({ field }) => (
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-3.5 py-2.5">
              <input
                type="checkbox"
                checked={field.value}
                onChange={(e) => field.onChange(e.target.checked)}
                className="h-4 w-4 rounded border-[#C9C5B9] accent-[#1B4332]"
              />
              <div>
                <div className="text-xs font-semibold text-[#14181F]">
                  I reviewed restrictions with this trainee ·{" "}
                  <span
                    className={
                      field.value ? "text-[#15803D]" : "text-[#B91C1C]"
                    }
                  >
                    {field.value ? "Confirmed" : "Pending"}
                  </span>
                </div>
                <div className="text-[11px] text-[#525866]">
                  Required before AI draft generation unlocks
                </div>
              </div>
            </label>
          )}
        />

        <TactileButton
          type="submit"
          disabled={isGenerating}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4332] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#143326] disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" />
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
            className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
              activeFeedback.error
                ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                : activeFeedback.abstained
                  ? "border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]"
                  : "border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]"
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
                <span className="rounded-md bg-white/70 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#14181F]">
                  {describePlanSource(activeFeedback.source).label}
                </span>
              ) : null}
            </div>
            {!activeFeedback.abstained && !activeFeedback.error ? (
              <Link
                href="/trainer/builder"
                className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-3 py-1.5 font-semibold text-white hover:bg-[#166534]"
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
