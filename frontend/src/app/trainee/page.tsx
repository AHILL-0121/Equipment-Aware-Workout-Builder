"use client";
import { workspacePage } from "@/components/layout/AppShell";

import { useState } from "react";
import { MyProfileForm } from "@/components/MyProfileForm";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  Flame,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import {
  ATHLETIC_EASE,
  AnimatedStatusBadge,
  PersonaAvatar,
  StaggerItem,
  StaggerList,
  TactileButton,
} from "@/components/motion/MotionPrimitives";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { getProfileImage } from "@/lib/media";
import {
  EQUIPMENT_LABELS,
  EXPERIENCE_LABELS,
  GENDER_LABELS,
  GOAL_LABELS,
  RESTRICTION_LABELS,
  SessionFeedbackPayload,
  SessionFeedbackSchema,
} from "@/lib/schemas";

function TraineePortalPage() {
  const { activeTrainee, activePlans, today } = useCoachPlan();
  return (
    <Portal key={today + activePlans[activeTrainee.trainee_id]?.version_id} />
  );
}

function Portal() {
  const {
    activeTrainee,
    activePlans,
    equipmentInventory,
    trainer,
    submitSessionLog,
    todayDay,
    today,
    week,
    sessionLogs,
    pauseReason,
  } = useCoachPlan();

  // Strictly enforce: Trainee ONLY sees their currently trainer-approved ACTIVE plan
  const approvedActivePlan = activePlans[activeTrainee.trainee_id] ?? null;
  const visiblePlan =
    approvedActivePlan && approvedActivePlan.status === "ACTIVE"
      ? approvedActivePlan
      : null;

  const [selectedDay, setSelectedDay] = useState<number>(
    todayDay?.day_number ?? 1,
  );
  const [checkedExerciseIds, setCheckedExerciseIds] = useState<string[]>([]);
  const [expandedAltId, setExpandedAltId] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const todayLog = sessionLogs.find((l) => l.date === today);
  const loggedStatus =
    todayLog?.day_number === selectedDay ? todayLog.status : undefined;
  const canLog = !logging && !todayLog && todayDay?.day_number === selectedDay;

  const outOfServiceSet = new Set(
    equipmentInventory
      .filter((i) => i.status === "Out of Service")
      .map((i) => i.type),
  );

  const { register, handleSubmit, reset } = useForm<SessionFeedbackPayload>({
    resolver: zodResolver(SessionFeedbackSchema),
    defaultValues: {
      difficulty_rating: "optimal",
      joint_discomfort: "none",
      request_alternative: false,
      note_category: "completed_as_prescribed",
    },
  });

  const handleSelectDay = (dayNumber: number) => {
    setSelectedDay(dayNumber);
    setExpandedAltId(null);
    reset();
  };

  const currentDay =
    visiblePlan?.days.find((d) => d.day_number === selectedDay) ??
    visiblePlan?.days[0] ??
    null;

  const totalExercises = currentDay?.exercises.length ?? 0;
  const completedCount = currentDay
    ? currentDay.exercises.filter(
        (ex) =>
          loggedStatus === "Completed" || checkedExerciseIds.includes(ex.id),
      ).length
    : 0;
  const progressPct =
    totalExercises > 0
      ? Math.round((completedCount / totalExercises) * 100)
      : 0;

  const toggleExercise = (id: string) => {
    setCheckedExerciseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const logSession = async (
    status: "Completed" | "Missed",
    feedback?: SessionFeedbackPayload,
  ) => {
    if (!visiblePlan || !currentDay || !canLog) return;
    setLogging(true);
    try {
      const result = await submitSessionLog({
        version_id: visiblePlan.version_id,
        day_number: currentDay.day_number,
        status,
        feedback,
      });
      if (result.ok) setCheckedExerciseIds([]);
    } finally {
      setLogging(false);
    }
  };
  const onCompleteSession = (feedback: SessionFeedbackPayload) =>
    logSession("Completed", feedback);
  const onMarkMissed = () => logSession("Missed");

  return (
    <>
      <div className="space-y-6">
        <section className="overflow-hidden rounded-2xl border border-[#E2E0D8] bg-white">
          <div className="bg-[#14181F] bg-athletic-grid p-4 sm:p-6 text-white">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-start gap-4 sm:items-center">
                <PersonaAvatar
                  src={getProfileImage("trainee", activeTrainee.gender)}
                  alt={`${activeTrainee.name} (${activeTrainee.gender}) trainee profile`}
                  initials={activeTrainee.initials}
                  fallbackTag="TRAINEE"
                  size="banner"
                  accent="emerald"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#1B4332] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#86EFAC]">
                      ID: {activeTrainee.trainee_id}
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#E2E8F0]">
                      {GENDER_LABELS[activeTrainee.gender]}
                    </span>
                    <span className="text-xs text-[#9CA3AF]">
                      Coach: {trainer?.name ?? "Unassigned"}
                    </span>
                  </div>
                  <h1 className="mt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                    {activeTrainee.name}
                  </h1>
                  <p className="mt-1 text-xs text-[#CBD5E1]">
                    {EXPERIENCE_LABELS[activeTrainee.experience_level]} •{" "}
                    {GOAL_LABELS[activeTrainee.goals]}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-white/10 bg-[#1D232D] px-4 py-3">
                  <div className="text-[11px] text-[#9CA3AF]">Adherence</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-[#86EFAC]">
                    {activeTrainee.adherence_rate}%
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#1D232D] px-4 py-3">
                  <div className="text-[11px] text-[#9CA3AF]">Streak</div>
                  <div className="mt-1 flex items-center gap-1 text-xl font-bold tabular-nums text-white">
                    <Flame className="h-4 w-4 text-[#D97706]" />
                    {activeTrainee.streak_days}d
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#1D232D] px-4 py-3">
                  <div className="text-[11px] text-[#9CA3AF]">Days / wk</div>
                  <div className="mt-1 flex items-center gap-1 text-xl font-bold tabular-nums text-white">
                    <Calendar className="h-4 w-4 text-[#86EFAC]" />
                    {activeTrainee.days_per_week}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <details>
            <summary className="px-6 py-4 text-sm font-bold text-brand">
              Screening and available equipment
            </summary>
            <div className="grid grid-cols-1 gap-5 p-6 lg:grid-cols-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#525866]">
                  <ShieldCheck className="h-4 w-4 text-[#15803D]" />
                  <span>
                    Restrictions (
                    {activeTrainee.restriction_data_confirmed
                      ? "Verified"
                      : "Pending Screening"}
                    )
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeTrainee.restrictions.length > 0 ? (
                    activeTrainee.restrictions.map((r) => (
                      <span
                        key={r}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-1 text-xs font-semibold text-[#B91C1C]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {RESTRICTION_LABELS[r]}
                      </span>
                    ))
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-semibold text-[#15803D]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {activeTrainee.restriction_data_confirmed
                        ? "No restrictions reported"
                        : "Awaiting confirmation"}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#525866]">
                  <Dumbbell className="h-4 w-4 text-[#1B4332]" />
                  <span>Available equipment</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeTrainee.available_equipment.map((eq) => (
                    <span
                      key={eq}
                      className="inline-flex items-center rounded-full border border-[#E2E0D8] bg-[#F7F6F2] px-3 py-1 text-xs font-semibold text-[#14181F]"
                    >
                      {EQUIPMENT_LABELS[eq]}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </details>
        </section>

        <MyProfileForm />
        {/* Active Approved Plan & Daily Session Logger */}
        {visiblePlan && currentDay ? (
          <>
            <section className="panel p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold tracking-tight">Your week</h2>
                <Link
                  href="/trainee/progress"
                  className="text-xs font-bold text-brand hover:underline"
                >
                  Session history →
                </Link>
              </div>
              <p className="mt-1 text-sm text-secondary-text">
                {todayLog?.status === "Completed"
                  ? "Today’s session is complete. Nice work!"
                  : todayLog
                    ? "One missed session is okay. Pick up at your next workout."
                    : todayDay
                      ? "Today · " + todayDay.day_label
                      : "Today is a rest day. Take time to recover."}
              </p>
              <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
                {week.map((item, i) => {
                  const status = sessionLogs.find(
                    (l) => l.date === item.date,
                  )?.status;
                  const text =
                    status ?? (item.day ? "Day " + item.day : "Rest");
                  return (
                    <button
                      key={item.date}
                      type="button"
                      aria-current={item.date === today ? "date" : undefined}
                      title={item.date + " · " + (item.label ?? text)}
                      disabled={!item.day}
                      onClick={() => item.day && handleSelectDay(item.day)}
                      className={
                        "rounded-xl py-3 text-[10px] font-semibold sm:text-xs " +
                        (item.date === today
                          ? "bg-brand text-white"
                          : status === "Completed"
                            ? "bg-green-50 text-green-800"
                            : status === "Missed"
                              ? "bg-amber-50 text-amber-800"
                              : item.day
                                ? "bg-[#e8f1ec] text-brand hover:bg-green-100"
                                : "bg-canvas text-secondary-text")
                      }
                    >
                      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}
                      <span className="my-1 block text-base font-bold">
                        {Number(item.date.slice(-2))}
                      </span>
                      <span className="hidden sm:block">{text}</span>
                      <span className="sm:hidden">
                        {status === "Completed" ? "Done" : text}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="rounded-2xl border border-[#E2E0D8] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#15803D]">
                    Trainer-Approved Plan ({visiblePlan.source})
                  </span>
                  <h2 className="mt-1 text-lg font-bold tracking-tight text-[#14181F]">
                    {currentDay.day_label}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#525866]">
                    Signed off by{" "}
                    <strong className="text-[#14181F]">
                      {visiblePlan.approved_by}
                    </strong>{" "}
                  </p>
                </div>

                <AnimatedStatusBadge
                  status={visiblePlan.status}
                  version={visiblePlan.version}
                />
              </div>

              {/* Day Tabs + Progress Fill */}
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E0D8] pb-3">
                  <div className="flex flex-wrap gap-1">
                    {visiblePlan.days.map((day) => {
                      const active = day.day_number === currentDay.day_number;
                      return (
                        <button
                          key={day.day_number}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectDay(day.day_number)}
                          className={`relative rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                            active
                              ? "text-white"
                              : "text-[#525866] hover:bg-[#F7F6F2] hover:text-[#14181F]"
                          }`}
                        >
                          {active ? (
                            <motion.span
                              layoutId="trainee-day-tab"
                              transition={{
                                duration: 0.2,
                                ease: ATHLETIC_EASE,
                              }}
                              className="absolute inset-0 rounded-lg bg-[#1B4332]"
                            />
                          ) : null}
                          <span className="relative z-10">{day.day_label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#525866]">
                    <Clock className="h-3.5 w-3.5 text-[#1B4332]" />
                    <span className="font-semibold text-[#14181F]">
                      {currentDay.focus}
                    </span>
                    <span className="font-mono tabular-nums">
                      (~{currentDay.estimated_minutes} min)
                    </span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#525866]">Session Completion</span>
                    <span className="font-mono tabular-nums text-[#1B4332]">
                      {completedCount} / {totalExercises} exercises (
                      {progressPct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E2E0D8]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${progressPct}%` }}
                      transition={{ duration: 0.22, ease: ATHLETIC_EASE }}
                      className="h-full rounded-full bg-[#15803D]"
                    />
                  </div>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Exercise Checklist */}
              <section className="lg:col-span-7 space-y-3">
                <StaggerList className="space-y-3">
                  {currentDay.exercises.map((ex) => {
                    const checked =
                      loggedStatus === "Completed" ||
                      checkedExerciseIds.includes(ex.id);
                    const altExpanded = expandedAltId === ex.id;
                    const equipmentOut = ex.equipment_types.some((k) =>
                      outOfServiceSet.has(k),
                    );

                    return (
                      <StaggerItem
                        key={ex.id}
                        className={`rounded-2xl border p-4 transition-colors ${
                          checked
                            ? "border-[#86EFAC] bg-[#DCFCE7]/35"
                            : "border-[#E2E0D8] bg-white"
                        }`}
                      >
                        <div className="flex items-start gap-3.5">
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.06 }}
                            whileTap={{ scale: 0.92 }}
                            aria-pressed={checked}
                            disabled={!canLog}
                            onClick={() => toggleExercise(ex.id)}
                            aria-label={`Mark ${ex.name} complete`}
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              checked
                                ? "border-[#15803D] bg-[#15803D] text-white"
                                : "border-[#C9C5B9] bg-[#F7F6F2] text-transparent hover:border-[#1B4332]"
                            }`}
                          >
                            <Check className="h-4 w-4" />
                          </motion.button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3
                                className={`text-sm font-bold ${
                                  checked
                                    ? "text-[#15803D] line-through"
                                    : "text-[#14181F]"
                                }`}
                              >
                                {ex.name}
                              </h3>
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F1EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B4332]">
                                <ShieldCheck className="h-3 w-3" />
                                {ex.safety_tag === "verified_safe"
                                  ? "Catalogue verified"
                                  : "Adjusted Range"}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-[#525866]">
                              <span>{ex.sets} sets</span>
                              <span>•</span>
                              <span>{ex.reps} reps</span>
                              <span>•</span>
                              <span>RPE {ex.rpe.toFixed(1)}</span>
                              <span>•</span>
                              <span>{ex.rest_seconds}s rest</span>
                            </div>

                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                                  equipmentOut
                                    ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                                    : "border-[#E2E0D8] bg-[#F7F6F2] text-[#14181F]"
                                }`}
                              >
                                <Dumbbell className="h-3 w-3" />
                                {ex.equipment_types
                                  .map((k) => EQUIPMENT_LABELS[k])
                                  .join(" + ")}
                                {equipmentOut ? " (Out of Service)" : ""}
                              </span>

                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAltId(altExpanded ? null : ex.id)
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] hover:underline"
                              >
                                <RefreshCw className="h-3 w-3" />
                                <span>Alternative review</span>
                                {altExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>

                            <AnimatePresence>
                              {altExpanded ? (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: "auto" }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{
                                    duration: 0.18,
                                    ease: ATHLETIC_EASE,
                                  }}
                                  className="mt-3 overflow-hidden"
                                >
                                  <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] p-3 text-xs">
                                    <div className="font-semibold text-[#14181F]">
                                      Station unavailable?{" "}
                                      <span className="text-[#1B4332]">
                                        {ex.safe_alternative_name}
                                      </span>
                                    </div>
                                    <div className="mt-1 text-[#525866]">
                                      Station:{" "}
                                      <span className="font-mono">
                                        {
                                          EQUIPMENT_LABELS[
                                            ex.safe_alternative_equipment
                                          ]
                                        }
                                      </span>{" "}
                                      • {ex.safety_note}
                                    </div>
                                  </div>
                                </motion.div>
                              ) : null}
                            </AnimatePresence>
                          </div>
                        </div>
                      </StaggerItem>
                    );
                  })}
                </StaggerList>
              </section>

              {/* Post-Workout Feedback Form */}
              <aside className="lg:col-span-5">
                <form
                  onSubmit={handleSubmit(onCompleteSession)}
                  className="rounded-2xl border border-[#E2E0D8] bg-white p-5 sm:p-6"
                >
                  <h3 className="text-base font-bold text-[#14181F]">
                    Session Sign-Off &amp; Feedback
                  </h3>
                  <p className="mt-1 text-xs text-[#525866]">
                    Log completion and notify Coach {trainer?.name} of any joint
                    discomfort or station swaps.
                  </p>

                  <div className="mt-4 space-y-3.5">
                    <div>
                      <label
                        htmlFor="fb-difficulty"
                        className="block text-xs font-semibold text-[#14181F]"
                      >
                        Session Load Rating
                      </label>
                      <select
                        id="fb-difficulty"
                        {...register("difficulty_rating")}
                        className="mt-1 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/70 px-3 py-2 text-xs font-medium text-[#14181F] outline-none focus:border-[#1B4332]"
                      >
                        <option value="too_easy">
                          Too Easy (Ready to Progress)
                        </option>
                        <option value="optimal">Optimal Target Load</option>
                        <option value="too_taxing">
                          Too Taxing (High Fatigue)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="fb-discomfort"
                        className="block text-xs font-semibold text-[#14181F]"
                      >
                        Joint Discomfort Check
                      </label>
                      <select
                        id="fb-discomfort"
                        {...register("joint_discomfort")}
                        className="mt-1 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/70 px-3 py-2 text-xs font-medium text-[#14181F] outline-none focus:border-[#1B4332]"
                      >
                        <option value="none">None — Pain-Free</option>
                        <option value="mild_awareness">
                          Mild Joint Awareness
                        </option>
                        <option value="discomfort_reported">
                          Discomfort Reported (Flag Coach)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="fb-category"
                        className="block text-xs font-semibold text-[#14181F]"
                      >
                        Execution Summary
                      </label>
                      <select
                        id="fb-category"
                        {...register("note_category")}
                        className="mt-1 w-full rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/70 px-3 py-2 text-xs font-medium text-[#14181F] outline-none focus:border-[#1B4332]"
                      >
                        <option value="completed_as_prescribed">
                          Completed as Prescribed
                        </option>
                        <option value="equipment_busy_substituted">
                          Used an alternative (Station Busy)
                        </option>
                        <option value="fatigue_modified">
                          Modified Sets/Reps for Fatigue
                        </option>
                        <option value="joint_pain_flag">
                          Stopped Movement Early (Joint Flag)
                        </option>
                      </select>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-3 py-2.5 text-xs font-medium text-[#14181F]">
                      <input
                        type="checkbox"
                        {...register("request_alternative")}
                        className="h-4 w-4 rounded accent-[#1B4332]"
                      />
                      <span>Request an alternative for next week</span>
                    </label>
                  </div>

                  <p className="mt-3 text-xs font-medium">
                    {logging
                      ? "Saving your session…"
                      : canLog
                        ? "Check off every exercise to finish this session."
                        : loggedStatus
                          ? "Today’s entry is saved."
                          : todayDay
                            ? "Open day " +
                              todayDay.day_number +
                              " to log today’s session."
                            : "You can preview workouts on your rest day."}
                  </p>
                  <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                    <TactileButton
                      type="submit"
                      disabled={!canLog || completedCount !== totalExercises}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4332] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#143326]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{logging ? "Saving…" : "Complete session"}</span>
                    </TactileButton>

                    <TactileButton
                      type="button"
                      disabled={!canLog}
                      onClick={onMarkMissed}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FECACA]"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Mark Missed</span>
                    </TactileButton>
                  </div>

                  <AnimatePresence>
                    {loggedStatus ? (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className={`mt-4 flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                          loggedStatus === "Completed"
                            ? "border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]"
                            : "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                        }`}
                      >
                        <span>
                          {currentDay.day_label} logged as {loggedStatus}.
                        </span>
                        <Link href="/trainee/progress" className="underline">
                          My Progress
                        </Link>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </form>
              </aside>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#C9C5B9] bg-white px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF3C7] text-[#D97706]">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-base font-bold text-[#14181F]">
              {pauseReason ?? "Your next plan is on the way"}
            </h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#525866]">
              {trainer
                ? "Your coach will review your restrictions before publishing a workout plan."
                : "No trainer assigned yet. Contact the administrator to request a trainer."}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

export default workspacePage(TraineePortalPage);
