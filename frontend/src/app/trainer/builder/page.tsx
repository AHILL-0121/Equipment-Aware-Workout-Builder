"use client";
import { workspacePage } from "@/components/layout/AppShell";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PlanTools } from "@/components/trainer/PlanTools";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Dumbbell,
  History,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";

import { GymLoader } from "@/components/motion/GymLoader";
import {
  ATHLETIC_EASE,
  AnimatedStatusBadge,
  PersonaAvatar,
  SlideDrawer,
  StaggerItem,
  StaggerList,
  TactileButton,
} from "@/components/motion/MotionPrimitives";
import { exerciseOptions } from "@/lib/adminQueries";
import { describePlanSource, getEligibleExercises } from "@/lib/eligibility";
import { getProfileImage } from "@/lib/media";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import {
  EQUIPMENT_LABELS,
  GOAL_LABELS,
  RESTRICTION_LABELS,
} from "@/lib/schemas";

const REP_PRESETS = [
  "5-7",
  "6-8",
  "8-10",
  "8-12",
  "10-12",
  "12-15",
  "15-20",
  "8-10/side",
];
const REVISION_PRESETS = [
  "Reduce lower-body axial load for joint comfort",
  "Swap dumbbell station due to peak-hour floor congestion",
  "Lower RPE target by 0.5 for deload week",
  "Increase rest interval for strength recovery",
];

function WorkoutBuilderPage() {
  const { activeTrainee } = useCoachPlan();
  return activeTrainee ? (
    <Builder key={activeTrainee.trainee_id} />
  ) : (
    <>
      <p>No trainees assigned yet.</p>
    </>
  );
}

function Builder() {
  const {
    trainees,
    activeTrainee,
    setActiveTraineeId,
    activePlans,
    draftPlans,
    equipmentInventory,
    auditLogs,
    updateDraftDays,
    updateExerciseField,
    approvePlan,
    saveDraft,
    rejectPlan,
    requestRevision,
    saveConstraintsAndGenerate,
  } = useCoachPlan();

  const catalogue = useQuery({
    ...exerciseOptions,
    enabled: activeTrainee.restriction_data_confirmed,
  });

  const workingPlan =
    draftPlans[activeTrainee.trainee_id] ??
    activePlans[activeTrainee.trainee_id] ??
    null;
  const liveTraineePlan = activePlans[activeTrainee.trainee_id] ?? null;

  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);
  const [selectedAddCode, setSelectedAddCode] = useState<string>("");
  const [busy, setBusy] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const perform = async (
    label: string,
    action: () => Promise<{ ok: boolean }>,
  ) => {
    if (busy) return;
    setBusy(label);
    try {
      if ((await action()).ok) {
        setRejecting(false);
        setShowRevisionMenu(false);
        setReason("");
      }
    } finally {
      setBusy("");
    }
  };
  const [showRevisionMenu, setShowRevisionMenu] = useState(false);
  const [revisionReason, setRevisionReason] = useState(REVISION_PRESETS[0]);

  const handleTraineeChange = (traineeId: string) => {
    setActiveTraineeId(traineeId);
    setSelectedDayNum(1);
    setShowRevisionMenu(false);
  };

  const outOfServiceSet = useMemo(
    () =>
      new Set(
        equipmentInventory
          .filter((item) => item.status === "Out of Service")
          .map((item) => item.type),
      ),
    [equipmentInventory],
  );

  const compatiblePool = useMemo(
    () =>
      getEligibleExercises(
        catalogue.data ?? [],
        equipmentInventory,
        activeTrainee,
      ),
    [catalogue.data, equipmentInventory, activeTrainee],
  );

  const currentDay =
    workingPlan?.days.find((d) => d.day_number === selectedDayNum) ??
    workingPlan?.days[0] ??
    null;

  const addableExercises = useMemo(() => {
    if (!currentDay) return [];
    const existing = new Set(currentDay.exercises.map((e) => e.exercise_id));
    return compatiblePool.filter((ex) => !existing.has(ex.id));
  }, [compatiblePool, currentDay]);

  const sourceInfo = workingPlan ? describePlanSource(workingPlan.source) : null;

  const handleAddExercise = () => {
    if (!workingPlan || workingPlan.status !== "DRAFT" || !currentDay) return;
    const chosen =
      addableExercises.find((e) => e.id === selectedAddCode) ??
      addableExercises[0];
    if (!chosen) return;
    const nextDays = workingPlan.days.map((d) =>
      d.day_number !== currentDay.day_number
        ? d
        : {
            ...d,
            exercises: [
              ...d.exercises,
              {
                id: `${currentDay.day_number}-${Date.now()}`,
                exercise_id: chosen.id,
                name: chosen.name,
                muscle_group: chosen.primary_muscle,
                equipment: chosen.required_equipment,
                equipment_types: chosen.equipment,
                sets: chosen.default_sets,
                reps: chosen.default_reps,
                rpe: chosen.default_rpe,
                rest_seconds: chosen.default_rest_seconds,
                safety_tag: "verified_safe" as const,
                safety_note: chosen.coaching_cue,
                safe_alternative_name: chosen.safe_regression,
                safe_alternative_equipment: chosen.required_equipment,
              },
            ],
          },
    );
    updateDraftDays(activeTrainee.trainee_id, nextDays);
    setSelectedAddCode("");
  };

  const handleRemoveExercise = (exerciseRowId: string) => {
    if (
      !workingPlan ||
      workingPlan.status !== "DRAFT" ||
      !currentDay ||
      currentDay.exercises.length <= 1
    ) {
      return;
    }
    const nextDays = workingPlan.days.map((d) =>
      d.day_number !== currentDay.day_number
        ? d
        : {
            ...d,
            exercises: d.exercises.filter((e) => e.id !== exerciseRowId),
          },
    );
    updateDraftDays(activeTrainee.trainee_id, nextDays);
  };

  const handleConfirmAndGenerate = async () => {
    if (busy) return;
    setBusy("generate");
    try {
      await saveConstraintsAndGenerate({
        trainee_id: activeTrainee.trainee_id,
        gender: activeTrainee.gender,
        experience_level: activeTrainee.experience_level,
        goals: activeTrainee.goals,
        restrictions: activeTrainee.restrictions,
        restriction_data_confirmed: true,
        available_equipment: activeTrainee.available_equipment,
        days_per_week: activeTrainee.days_per_week,
      });
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <div className="space-y-6">
        <h1 className="page-title">Workout builder</h1>
        <section className="rounded-2xl border border-[#E2E0D8] bg-white p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5">
              <PersonaAvatar
                src={getProfileImage("trainee", activeTrainee.gender)}
                alt={`${activeTrainee.name} (${activeTrainee.gender}) trainee profile`}
                initials={activeTrainee.initials}
                fallbackTag="TRAINEE"
                size="md"
                accent="emerald"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
                    Training profile
                  </span>
                  <span className="rounded bg-[#F7F6F2] px-2 py-0.5 font-mono text-[11px] text-[#525866]">
                    {GOAL_LABELS[activeTrainee.goals].split(" ")[0]} •{" "}
                    {activeTrainee.experience_level}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Select trainee for workout builder"
                    value={activeTrainee.trainee_id}
                    onChange={(e) => handleTraineeChange(e.target.value)}
                    className="rounded-lg border border-[#E2E0D8] bg-[#F7F6F2] px-2.5 py-1 text-sm font-bold text-[#14181F] outline-none focus:border-[#1B4332]"
                  >
                    {trainees.map((t) => (
                      <option key={t.trainee_id} value={t.trainee_id}>
                        {t.name} ({t.trainee_id})
                      </option>
                    ))}
                  </select>

                  {workingPlan ? (
                    <AnimatedStatusBadge
                      status={workingPlan.status}
                      version={workingPlan.version}
                    />
                  ) : null}

                  {sourceInfo ? (
                    <span
                      title={sourceInfo.description}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                        sourceInfo.tone === "ml"
                          ? "bg-[#E0E7FF] text-[#3730A3]"
                          : sourceInfo.tone === "manual"
                            ? "bg-[#F3F4F6] text-[#374151]"
                            : "bg-[#FEF3C7] text-[#92400E]"
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {sourceInfo.label}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-3 py-2">
                <span className="text-[#525866]">Published plan · </span>
                <span className="font-mono font-semibold text-[#14181F]">
                  {liveTraineePlan
                    ? `${liveTraineePlan.version} (${liveTraineePlan.status})`
                    : "None published yet"}
                </span>
              </div>
              <Link
                href="/trainer"
                className="inline-flex items-center gap-1 rounded-xl border border-[#E2E0D8] bg-white px-3 py-2 font-semibold text-[#14181F] hover:bg-[#F7F6F2]"
              >
                <span>Edit Intake</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        <PlanTools
          key={
            activeTrainee.trainee_id +
            "-" +
            activeTrainee.days_per_week +
            "-" +
            workingPlan?.version_id
          }
        />
        {/* Abstention State Gate if restriction_data_confirmed === false */}
        {!activeTrainee.restriction_data_confirmed ? (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: ATHLETIC_EASE }}
            className="rounded-2xl border-2 border-[#FCA5A5] bg-[#FEE2E2]/60 p-6 sm:p-8"
          >
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#B91C1C] text-white">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#B91C1C] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
                    Screening required
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-[#14181F]">
                    Review restrictions with {activeTrainee.name} (
                    {activeTrainee.trainee_id})
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#525866]">
                    Check the recorded restrictions (
                    {activeTrainee.restrictions
                      .map((r) => RESTRICTION_LABELS[r])
                      .join(", ") || "none listed"}
                    ) with your trainee before generating a plan.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <TactileButton
                  disabled={!!busy}
                  onClick={handleConfirmAndGenerate}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1B4332] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#143326]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Confirm screening and generate draft</span>
                </TactileButton>
                <Link
                  href="/trainer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#E2E0D8] bg-white px-4 py-2.5 text-sm font-semibold text-[#14181F] hover:bg-[#F7F6F2]"
                >
                  <span>Return to Intake Form</span>
                </Link>
              </div>
            </div>
          </motion.section>
        ) : workingPlan && currentDay ? (
          /* Asymmetric Workbench Grid: 7 cols Workout Table + 5 cols AI Rationale & Approval Gate */
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Left Workbench: Day Tabs + Editable Exercise Rows */}
            <section className="xl:col-span-7 space-y-4">
              <div className="rounded-2xl border border-[#E2E0D8] bg-white p-5">
                {/* Day Tabs with shared layoutId underline */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E0D8] pb-3">
                  <div className="flex flex-wrap items-center gap-1">
                    {workingPlan.days.map((day) => {
                      const active = day.day_number === currentDay.day_number;
                      return (
                        <button
                          key={day.day_number}
                          type="button"
                          onClick={() => setSelectedDayNum(day.day_number)}
                          className={`relative px-3.5 py-2 text-xs font-bold transition-colors ${
                            active
                              ? "text-[#1B4332]"
                              : "text-[#525866] hover:text-[#14181F]"
                          }`}
                        >
                          <span>{day.day_label}</span>
                          {active ? (
                            <motion.div
                              layoutId="builder-day-underline"
                              transition={{
                                duration: 0.2,
                                ease: ATHLETIC_EASE,
                              }}
                              className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#1B4332]"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#525866]">
                    <Clock className="h-3.5 w-3.5 text-[#1B4332]" />
                    <span className="font-medium">{currentDay.focus}</span>
                    <span className="font-mono tabular-nums text-[#14181F]">
                      (~{currentDay.estimated_minutes} min)
                    </span>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${activeTrainee.trainee_id}-${currentDay.day_number}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: ATHLETIC_EASE }}
                  >
                    <StaggerList className="mt-4 space-y-3">
                      {currentDay.exercises.map((ex, index) => {
                        const isStationOut = ex.equipment_types.some((k) =>
                          outOfServiceSet.has(k),
                        );
                        return (
                          <StaggerItem
                            key={ex.id}
                            className={`rounded-xl border p-4 transition-colors ${
                              isStationOut
                                ? "border-[#FCA5A5] bg-[#FEE2E2]/40"
                                : "border-[#E2E0D8] bg-[#F7F6F2]/50 hover:bg-white"
                            }`}
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] font-bold tabular-nums text-[#525866]">
                                    0{index + 1}
                                  </span>
                                  <h3 className="text-sm font-bold text-[#14181F]">
                                    {ex.name}
                                  </h3>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                      ex.safety_tag === "verified_safe"
                                        ? "bg-[#DCFCE7] text-[#15803D]"
                                        : "bg-[#FEF3C7] text-[#D97706]"
                                    }`}
                                  >
                                    {ex.safety_tag === "verified_safe" ? (
                                      <ShieldCheck className="h-3 w-3" />
                                    ) : (
                                      <AlertTriangle className="h-3 w-3" />
                                    )}
                                    {ex.safety_tag === "verified_safe"
                                      ? "Catalogue verified"
                                      : "Adjusted Range"}
                                  </span>
                                </div>

                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#525866]">
                                  <span>{ex.muscle_group}</span>
                                  <span>•</span>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                                      isStationOut
                                        ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                                        : "border-[#E2E0D8] bg-white text-[#14181F]"
                                    }`}
                                  >
                                    <Dumbbell className="h-3 w-3" />
                                    {ex.equipment_types
                                      .map((k) => EQUIPMENT_LABELS[k])
                                      .join(" + ")}
                                    {isStationOut ? " (Out of Service!)" : ""}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-xs text-[#525866]">
                                  {ex.safety_note}
                                </p>
                              </div>

                              {workingPlan.status === "DRAFT" ? (
                                <button
                                  type="button"
                                  disabled={
                                    !!busy || currentDay.exercises.length <= 1
                                  }
                                  title={
                                    currentDay.exercises.length <= 1
                                      ? "Each training day needs at least one exercise"
                                      : `Remove ${ex.name}`
                                  }
                                  aria-label={`Remove ${ex.name}`}
                                  onClick={() => handleRemoveExercise(ex.id)}
                                  className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-[#E2E0D8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#525866] hover:border-[#FCA5A5] hover:bg-[#FEE2E2] hover:text-[#B91C1C] disabled:opacity-40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Remove</span>
                                </button>
                              ) : null}
                            </div>

                            <fieldset
                              disabled={
                                !!busy || workingPlan.status !== "DRAFT"
                              }
                              className="mt-3.5 grid grid-cols-2 gap-2.5 border-t border-[#E2E0D8] pt-3 sm:grid-cols-4"
                            >
                              <div className="rounded-lg border border-[#E2E0D8] bg-white px-2.5 py-1.5">
                                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#525866]">
                                  Sets
                                </label>
                                <div className="mt-1 flex items-center justify-between">
                                  <button
                                    aria-label={"Decrease sets for " + ex.name}
                                    type="button"
                                    onClick={() =>
                                      updateExerciseField(
                                        activeTrainee.trainee_id,
                                        currentDay.day_number,
                                        ex.id,
                                        { sets: Math.max(1, ex.sets - 1) },
                                      )
                                    }
                                    className="h-8 w-8 rounded border border-[#E2E0D8] text-xs font-bold hover:bg-[#F7F6F2]"
                                  >
                                    -
                                  </button>
                                  <span className="font-mono text-sm font-bold tabular-nums text-[#14181F]">
                                    {ex.sets}
                                  </span>
                                  <button
                                    aria-label={"Increase sets for " + ex.name}
                                    type="button"
                                    onClick={() =>
                                      updateExerciseField(
                                        activeTrainee.trainee_id,
                                        currentDay.day_number,
                                        ex.id,
                                        { sets: Math.min(8, ex.sets + 1) },
                                      )
                                    }
                                    className="h-8 w-8 rounded border border-[#E2E0D8] text-xs font-bold hover:bg-[#F7F6F2]"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              <div className="rounded-lg border border-[#E2E0D8] bg-white px-2.5 py-1.5">
                                <label
                                  htmlFor={`reps-${ex.id}`}
                                  className="block text-[10px] font-semibold uppercase tracking-wider text-[#525866]"
                                >
                                  Reps
                                </label>
                                <select
                                  id={`reps-${ex.id}`}
                                  value={ex.reps}
                                  onChange={(e) =>
                                    updateExerciseField(
                                      activeTrainee.trainee_id,
                                      currentDay.day_number,
                                      ex.id,
                                      { reps: e.target.value },
                                    )
                                  }
                                  className="mt-1 w-full bg-transparent font-mono text-sm font-bold tabular-nums text-[#14181F] outline-none"
                                >
                                  {Array.from(
                                    new Set([ex.reps, ...REP_PRESETS]),
                                  ).map((rp) => (
                                    <option key={rp} value={rp}>
                                      {rp}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="rounded-lg border border-[#E2E0D8] bg-white px-2.5 py-1.5">
                                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#525866]">
                                  RPE
                                </label>
                                <div className="mt-1 flex items-center justify-between">
                                  <button
                                    aria-label={"Decrease RPE for " + ex.name}
                                    type="button"
                                    onClick={() =>
                                      updateExerciseField(
                                        activeTrainee.trainee_id,
                                        currentDay.day_number,
                                        ex.id,
                                        {
                                          rpe: Math.max(
                                            5,
                                            Number((ex.rpe - 0.5).toFixed(1)),
                                          ),
                                        },
                                      )
                                    }
                                    className="h-8 w-8 rounded border border-[#E2E0D8] text-xs font-bold hover:bg-[#F7F6F2]"
                                  >
                                    -
                                  </button>
                                  <span className="font-mono text-sm font-bold tabular-nums text-[#14181F]">
                                    {ex.rpe.toFixed(1)}
                                  </span>
                                  <button
                                    aria-label={"Increase RPE for " + ex.name}
                                    type="button"
                                    onClick={() =>
                                      updateExerciseField(
                                        activeTrainee.trainee_id,
                                        currentDay.day_number,
                                        ex.id,
                                        {
                                          rpe: Math.min(
                                            9.5,
                                            Number((ex.rpe + 0.5).toFixed(1)),
                                          ),
                                        },
                                      )
                                    }
                                    className="h-8 w-8 rounded border border-[#E2E0D8] text-xs font-bold hover:bg-[#F7F6F2]"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              <div className="rounded-lg border border-[#E2E0D8] bg-white px-2.5 py-1.5">
                                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#525866]">
                                  Rest (sec)
                                </label>
                                <div className="mt-1 flex items-center justify-between">
                                  <button
                                    aria-label={
                                      "Decrease rest duration for " + ex.name
                                    }
                                    type="button"
                                    onClick={() =>
                                      updateExerciseField(
                                        activeTrainee.trainee_id,
                                        currentDay.day_number,
                                        ex.id,
                                        {
                                          rest_seconds: Math.max(
                                            30,
                                            ex.rest_seconds - 15,
                                          ),
                                        },
                                      )
                                    }
                                    className="h-8 w-8 rounded border border-[#E2E0D8] text-xs font-bold hover:bg-[#F7F6F2]"
                                  >
                                    -
                                  </button>
                                  <span className="font-mono text-sm font-bold tabular-nums text-[#14181F]">
                                    {ex.rest_seconds}s
                                  </span>
                                  <button
                                    aria-label={
                                      "Increase rest duration for " + ex.name
                                    }
                                    type="button"
                                    onClick={() =>
                                      updateExerciseField(
                                        activeTrainee.trainee_id,
                                        currentDay.day_number,
                                        ex.id,
                                        {
                                          rest_seconds: Math.min(
                                            180,
                                            ex.rest_seconds + 15,
                                          ),
                                        },
                                      )
                                    }
                                    className="h-8 w-8 rounded border border-[#E2E0D8] text-xs font-bold hover:bg-[#F7F6F2]"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </fieldset>
                          </StaggerItem>
                        );
                      })}
                    </StaggerList>

                    {workingPlan.status === "DRAFT" ? (
                      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-dashed border-[#C9C5B9] bg-[#F7F6F2]/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor="builder-add-exercise"
                            className="block text-[11px] font-semibold text-[#14181F]"
                          >
                            Add compatible exercise to {currentDay.day_label}
                          </label>
                          {addableExercises.length > 0 ? (
                            <select
                              id="builder-add-exercise"
                              value={selectedAddCode || addableExercises[0].id}
                              onChange={(e) =>
                                setSelectedAddCode(e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-[#E2E0D8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14181F] outline-none focus:border-[#1B4332]"
                            >
                              {addableExercises.map((ex) => (
                                <option key={ex.id} value={ex.id}>
                                  {ex.name} ({ex.primary_muscle} ·{" "}
                                  {ex.equipment
                                    .map((g) => EQUIPMENT_LABELS[g])
                                    .join(" + ")}
                                  )
                                </option>
                              ))}
                            </select>
                          ) : (
                            <p className="mt-1 text-[11px] text-[#525866]">
                              All compatible verified exercises for this
                              trainee&apos;s current equipment and restrictions
                              are already scheduled on this day.
                            </p>
                          )}
                        </div>
                        {addableExercises.length > 0 ? (
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={handleAddExercise}
                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add exercise</span>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </motion.div>
                </AnimatePresence>
              </div>
            </section>

            {/* Right Drawer: AI Rationale, Safety Audit & Plan review */}
            <aside className="xl:col-span-5 space-y-4">
              <SlideDrawer className="space-y-4">
                {/* Approval Gate Card */}
                <div className="rounded-2xl border border-[#E2E0D8] bg-[#14181F] p-5 text-white">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ClipboardCheck className="h-4 w-4 text-[#86EFAC]" />
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#86EFAC]">
                        Plan review
                      </span>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#94A3B8]">
                      {workingPlan.version}
                    </span>
                  </div>

                  <h2 className="mt-2 text-base font-bold">Trainer approval</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                    {workingPlan.status === "DRAFT"
                      ? "Approve this version to publish it to " +
                        activeTrainee.name +
                        "."
                      : "Request a revision to prepare a new draft."}
                  </p>
                  <fieldset
                    className="mt-4 grid grid-cols-2 gap-2 text-xs font-bold disabled:opacity-60"
                    disabled={!!busy}
                  >
                    {workingPlan.status === "DRAFT" && (
                      <>
                        <button
                          onClick={() =>
                            perform("save", () =>
                              saveDraft(activeTrainee.trainee_id),
                            )
                          }
                          className="rounded-xl border border-white/20 p-3 hover:bg-white/10"
                        >
                          {busy === "save" ? "Saving…" : "Save draft"}
                        </button>
                        <button
                          aria-expanded={rejecting}
                          onClick={() => {
                            setRejecting(!rejecting);
                            setShowRevisionMenu(false);
                          }}
                          className="rounded-xl border border-red-300/30 p-3 text-red-200 hover:bg-red-500/20"
                        >
                          Reject
                        </button>
                        <button
                          onClick={() =>
                            perform("approve", () =>
                              approvePlan(activeTrainee.trainee_id),
                            )
                          }
                          className="flex items-center justify-center gap-1 rounded-xl bg-[#15803D] p-3 hover:bg-[#166534]"
                        >
                          <CheckCircle2 size={16} />
                          {busy === "approve" ? "Publishing…" : "Approve"}
                        </button>
                      </>
                    )}
                    <button
                      aria-expanded={showRevisionMenu}
                      onClick={() => {
                        setShowRevisionMenu(!showRevisionMenu);
                        setRejecting(false);
                      }}
                      className="flex items-center justify-center gap-1 rounded-xl border border-white/20 p-3 hover:bg-white/10"
                    >
                      <RotateCcw size={14} />
                      Request revision
                    </button>
                  </fieldset>
                  {rejecting && (
                    <form
                      className="mt-4 space-y-3 text-xs"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (reason.trim())
                          void perform("reject", () =>
                            rejectPlan(activeTrainee.trainee_id, reason.trim()),
                          );
                      }}
                    >
                      <label className="block">
                        Reason for rejection
                        <input
                          required
                          maxLength={160}
                          className="field mt-2"
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </label>
                      <button type="button" onClick={() => setRejecting(false)}>
                        Cancel
                      </button>
                      <button
                        disabled={!!busy || !reason.trim()}
                        className="btn ml-3 bg-red-700 hover:bg-red-800"
                      >
                        Reject draft
                      </button>
                    </form>
                  )}

                  <AnimatePresence>
                    {showRevisionMenu ? (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-[#1D232D] p-3"
                      >
                        <label
                          htmlFor="revision-reason"
                          className="block text-[11px] font-semibold text-[#CBD5E1]"
                        >
                          Reason for revision
                        </label>
                        <select
                          id="revision-reason"
                          value={revisionReason}
                          onChange={(e) => setRevisionReason(e.target.value)}
                          className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#14181F] px-2.5 py-2 text-xs text-white outline-none"
                        >
                          {REVISION_PRESETS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <div className="mt-2.5 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowRevisionMenu(false)}
                            className="rounded-lg px-2.5 py-1 text-xs text-[#9CA3AF] hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() =>
                              perform("revise", () =>
                                requestRevision(
                                  activeTrainee.trainee_id,
                                  revisionReason,
                                ),
                              )
                            }
                            className="rounded-lg bg-[#D97706] px-3 py-1 text-xs font-bold text-white hover:bg-[#B45309]"
                          >
                            Request revision
                          </button>
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>

                {/* AI Rationale & Safety Audit Drawer */}
                <div className="rounded-2xl border border-[#E2E0D8] bg-white p-5">
                  <div className="flex items-center justify-between border-b border-[#E2E0D8] pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[#1B4332]" />
                      <h3 className="text-sm font-bold text-[#14181F]">
                        {sourceInfo?.label ?? workingPlan.source} rationale
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F1EC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1B4332]">
                      <Lock className="h-3 w-3" />
                      Review required
                    </span>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[#525866]">
                    {workingPlan.ai_rationale}
                  </p>
                  {workingPlan.pause_reason || workingPlan.revision_reason ? (
                    <p className="mt-2 rounded-lg border border-[#FCD34D] bg-[#FEF3C7]/60 px-3 py-2 text-[11px] font-medium text-[#92400E]">
                      {workingPlan.pause_reason} {workingPlan.revision_reason}
                    </p>
                  ) : null}
                  {workingPlan.safety_flags.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {workingPlan.safety_flags.map((flag, idx) => (
                        <span
                          key={`${flag}-${idx}`}
                          className="rounded-md border border-[#E2E0D8] bg-[#F7F6F2] px-2 py-1 text-[10px] font-medium text-[#525866]"
                        >
                          {flag}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#525866]">
                      Excluded Movements ({workingPlan.exclusions.length})
                    </div>
                    <StaggerList className="mt-2 space-y-2">
                      {workingPlan.exclusions.map((excl, idx) => (
                        <StaggerItem
                          key={`${excl.exercise_name}-${idx}`}
                          className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#14181F]">
                              {excl.exercise_name}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                excl.reason_type === "restriction"
                                  ? "bg-[#FEE2E2] text-[#B91C1C]"
                                  : "bg-[#FEF3C7] text-[#D97706]"
                              }`}
                            >
                              {excl.triggered_by}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-[#525866]">
                            Substituted with:{" "}
                            <span className="font-semibold text-[#15803D]">
                              {excl.replacement_used}
                            </span>
                          </div>
                        </StaggerItem>
                      ))}
                    </StaggerList>
                  </div>
                </div>

                {/* Immutable Audit Trail */}
                <div className="rounded-2xl border border-[#E2E0D8] bg-white p-5">
                  <div className="flex items-center gap-2 border-b border-[#E2E0D8] pb-3">
                    <History className="h-4 w-4 text-[#525866]" />
                    <h3 className="text-sm font-bold text-[#14181F]">
                      Immutable Plan Audit Log
                    </h3>
                  </div>
                  <div className="mt-3 space-y-2.5 max-h-60 overflow-y-auto pr-1">
                    {auditLogs
                      .filter((a) => a.entity_id === workingPlan.id)
                      .slice(0, 6)
                      .map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-lg border border-[#E2E0D8] bg-[#F7F6F2]/60 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold text-[#1B4332]">
                              {entry.action} • {entry.version}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-[#767C89]">
                              {entry.timestamp}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#525866]">
                            {entry.summary}
                          </p>
                        </div>
                      ))}
                  </div>
                </div>
              </SlideDrawer>
            </aside>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E2E0D8] bg-white p-8 text-center">
            <p className="text-sm font-medium text-[#525866]">
              No draft or active plan exists yet for {activeTrainee.name}.
            </p>
            <button
              type="button"
              disabled={!!busy}
              onClick={handleConfirmAndGenerate}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {busy === "generate"
                ? "Generating draft…"
                : "Generate Initial Draft"}
            </button>
          </div>
        )}
      </div>
      {busy === "generate" ? <GymLoader /> : null}
    </>
  );
}

export default workspacePage(WorkoutBuilderPage);
