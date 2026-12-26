"use client";
import { workspacePage } from "@/components/layout/AppShell";
import { adherenceLabel } from "@/lib/schemas";

import { useState } from "react";
import { MyProfileForm } from "@/components/MyProfileForm";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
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
        <section className="border-b border-hairline">
          <div className="profile-header">
            <div className="flex items-center gap-4">
              <PersonaAvatar
                src={getProfileImage("trainee", activeTrainee.gender)}
                alt={`${activeTrainee.name} profile`}
                initials={activeTrainee.initials}
                fallbackTag="TRAINEE"
                size="banner"
                accent="emerald"
              />
              <div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-secondary-text">
                  <span className="eyebrow">ID: {activeTrainee.trainee_id}</span>
                  <span>{GENDER_LABELS[activeTrainee.gender]}</span>
                  <span>Coach: {trainer?.name ?? "Unassigned"}</span>
                </div>
                <h1 className="page-title my-1">{activeTrainee.name}</h1>
                <p className="text-sm text-secondary-text">
                  {EXPERIENCE_LABELS[activeTrainee.experience_level]} ·{" "}
                  {GOAL_LABELS[activeTrainee.goals]}
                </p>
              </div>
            </div>
            <div className="profile-stats shrink-0">
              <div>
                Adherence
                <strong>{adherenceLabel(activeTrainee.adherence_rate)}</strong>
              </div>
              <div>
                Streak
                <strong>{activeTrainee.streak_days}d</strong>
              </div>
              <div>
                Days / wk
                <strong>{activeTrainee.days_per_week}</strong>
              </div>
            </div>
          </div>
          <details>
            <summary className="py-3 text-sm font-semibold text-brand">
              Screening and available equipment
            </summary>
            <div className="grid grid-cols-1 gap-5 pb-5 lg:grid-cols-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-secondary-text">
                  <ShieldCheck className="h-4 w-4 text-status-active" />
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
                        className="inline-flex items-center gap-1.5 rounded border border-status-alert/35 bg-alert-soft px-3 py-1 text-xs font-semibold text-status-alert"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {RESTRICTION_LABELS[r]}
                      </span>
                    ))
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded bg-surface-muted px-3 py-1 text-xs font-semibold text-status-active">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {activeTrainee.restriction_data_confirmed
                        ? "No restrictions reported"
                        : "Awaiting confirmation"}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-secondary-text">
                  <Dumbbell className="h-4 w-4 text-brand" />
                  <span>Available equipment</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeTrainee.available_equipment.map((eq) => (
                    <span
                      key={eq}
                      className="inline-flex items-center rounded border border-hairline bg-canvas px-3 py-1 text-xs font-semibold text-ink"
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
            <section className="panel px-2 py-4 min-[375px]:p-4 sm:p-6">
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
                  ? "Today’s session is complete."
                  : todayLog
                    ? "Today’s session is marked as missed."
                    : todayDay
                      ? "Today · " + todayDay.day_label
                      : "Today is a rest day."}
              </p>
              <div className="mt-4 grid grid-cols-7 gap-0.5 sm:gap-2">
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
                        "rounded py-2 text-[10px] font-medium min-[375px]:text-[11px] sm:text-sm " +
                        (item.date === today
                          ? "bg-brand text-white"
                          : status === "Completed"
                            ? "bg-surface-muted text-brand"
                            : status === "Missed"
                              ? "bg-draft-soft text-status-draft"
                              : item.day
                                ? "bg-brand/10 text-brand hover:bg-brand/20"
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
            <section className="panel p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-status-active">
                    Trainer-approved plan ({visiblePlan.source})
                  </span>
                  <h2 className="mt-1 text-lg font-bold tracking-tight text-ink">
                    {currentDay.day_label}
                  </h2>
                  <p className="mt-0.5 text-xs text-secondary-text">
                    Signed off by{" "}
                    <strong className="text-ink">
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
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
                  <div className="flex flex-wrap gap-1">
                    {visiblePlan.days.map((day) => {
                      const active = day.day_number === currentDay.day_number;
                      return (
                        <button
                          key={day.day_number}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectDay(day.day_number)}
                          className={`relative rounded-md px-3.5 py-2 text-xs font-bold transition-colors ${
                            active
                              ? "text-white"
                              : "text-secondary-text hover:bg-canvas hover:text-ink"
                          }`}
                        >
                          {active ? (
                            <motion.span
                              layoutId="trainee-day-tab"
                              transition={{
                                duration: 0.2,
                                ease: ATHLETIC_EASE,
                              }}
                              className="absolute inset-0 rounded-md bg-brand"
                            />
                          ) : null}
                          <span className="relative z-10">{day.day_label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-secondary-text">
                    <Clock className="h-3.5 w-3.5 text-brand" />
                    <span className="font-semibold text-ink">
                      {currentDay.focus}
                    </span>
                    <span className="tabular-nums">
                      (~{currentDay.estimated_minutes} min)
                    </span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-secondary-text">Session completion</span>
                    <span className="tabular-nums text-brand">
                      {completedCount} / {totalExercises} exercises (
                      {progressPct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${progressPct}%` }}
                      transition={{ duration: 0.22, ease: ATHLETIC_EASE }}
                      className="h-full rounded-full bg-status-active"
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
                        className={`rounded-md border p-4 transition-colors ${
                          checked
                            ? "border-brand/25 bg-surface-muted/35"
                            : "border-hairline bg-surface"
                        }`}
                      >
                        <div className="flex items-start gap-3.5">
                          <button
                            type="button"
                            aria-pressed={checked}
                            disabled={!canLog}
                            onClick={() => toggleExercise(ex.id)}
                            aria-label={`Mark ${ex.name} complete`}
                            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
                              checked
                                ? "border-status-active bg-status-active text-white"
                                : "border-hairline bg-canvas text-transparent hover:border-brand"
                            }`}
                          >
                            <Check className="h-4 w-4" />
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3
                                className={`text-sm font-bold ${
                                  checked
                                    ? "text-status-active line-through"
                                    : "text-ink"
                                }`}
                              >
                                {ex.name}
                              </h3>
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                                <ShieldCheck className="h-3 w-3" />
                                {ex.safety_tag === "verified_safe"
                                  ? "Catalogue verified"
                                  : "Adjusted Range"}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[13px] tabular-nums text-secondary-text">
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
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${
                                  equipmentOut
                                    ? "border-status-alert/35 bg-alert-soft text-status-alert"
                                    : "border-hairline bg-canvas text-ink"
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
                                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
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
                                  <div className="rounded-md border border-hairline bg-canvas p-3 text-xs">
                                    <div className="font-semibold text-ink">
                                      Station unavailable?{" "}
                                      <span className="text-brand">
                                        {ex.safe_alternative_name}
                                      </span>
                                    </div>
                                    <div className="mt-1 text-secondary-text">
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
                  className="panel p-5 sm:p-6"
                >
                  <h3 className="text-base font-bold text-ink">
                    Log your session
                  </h3>
                  <p className="mt-1 text-sm text-secondary-text">
                    Tell Coach {trainer?.name} about any joint discomfort or equipment changes.
                  </p>

                  <div className="mt-4 space-y-3.5">
                    <div>
                      <label
                        htmlFor="fb-difficulty"
                        className="block text-sm font-semibold text-ink"
                      >
                        How hard was the session?
                      </label>
                      <select
                        id="fb-difficulty"
                        {...register("difficulty_rating")}
                        className="field mt-1"
                      >
                        <option value="too_easy">
                          Too easy (ready to progress)
                        </option>
                        <option value="optimal">On target</option>
                        <option value="too_taxing">
                          Too hard (high fatigue)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="fb-discomfort"
                        className="block text-sm font-semibold text-ink"
                      >
                        Joint discomfort
                      </label>
                      <select
                        id="fb-discomfort"
                        {...register("joint_discomfort")}
                        className="field mt-1"
                      >
                        <option value="none">None (pain-free)</option>
                        <option value="mild_awareness">
                          Mild joint awareness
                        </option>
                        <option value="discomfort_reported">
                          Discomfort (notify coach)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="fb-category"
                        className="block text-sm font-semibold text-ink"
                      >
                        How did the session go?
                      </label>
                      <select
                        id="fb-category"
                        {...register("note_category")}
                        className="field mt-1"
                      >
                        <option value="completed_as_prescribed">
                          Completed as planned
                        </option>
                        <option value="equipment_busy_substituted">
                          Used an alternative (station busy)
                        </option>
                        <option value="fatigue_modified">
                          Adjusted sets or reps due to fatigue
                        </option>
                        <option value="joint_pain_flag">
                          Stopped early due to joint discomfort
                        </option>
                      </select>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-hairline bg-canvas px-3 py-2.5 text-xs font-medium text-ink">
                      <input
                        type="checkbox"
                        {...register("request_alternative")}
                        className="h-4 w-4 rounded accent-brand"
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
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <TactileButton
                      type="submit"
                      disabled={!canLog || completedCount !== totalExercises}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-hover"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{logging ? "Saving…" : "Complete session"}</span>
                    </TactileButton>

                    <TactileButton
                      type="button"
                      disabled={!canLog}
                      onClick={onMarkMissed}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-status-alert/35 bg-alert-soft px-3.5 py-2.5 text-xs font-bold text-status-alert hover:bg-status-alert/20"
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
                        className={`mt-4 flex items-center justify-between rounded-md border px-3.5 py-2.5 text-xs font-semibold ${
                          loggedStatus === "Completed"
                            ? "border-brand/25 bg-surface-muted text-status-active"
                            : "border-status-alert/35 bg-alert-soft text-status-alert"
                        }`}
                      >
                        <span>
                          {currentDay.day_label} logged as {loggedStatus}.
                        </span>
                        <Link href="/trainee/progress" className="underline">
                          My progress
                        </Link>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </form>
              </aside>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-hairline bg-surface px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-draft-soft text-status-draft">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-base font-bold text-ink">
              {pauseReason ?? "No active workout plan"}
            </h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-secondary-text">
              {trainer
                ? "Your coach will review your restrictions before publishing a workout plan."
                : "Ask your gym admin to assign a trainer."}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

export default workspacePage(TraineePortalPage);
