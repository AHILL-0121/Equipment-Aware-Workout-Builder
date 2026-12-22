"use client";
import { workspacePage } from "@/components/layout/AppShell";

import Link from "next/link";
import { ProgressCharts } from "@/components/DeferredCharts";

import { ArrowLeft, CheckCircle2, Flame } from "lucide-react";

import { StaggerItem, StaggerList } from "@/components/motion/MotionPrimitives";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";

function TraineeProgressPage() {
  const { activeTrainee, weeklyAdherence, sessionLogs } = useCoachPlan();

  // Strictly filter logs to ONLY the logged-in trainee
  const myLogs = sessionLogs.filter(
    (log) => log.trainee_id === activeTrainee.trainee_id,
  );
  const myCompleted = myLogs.filter((l) => l.status === "Completed").length;
  const myMissed = myLogs.filter((l) => l.status === "Missed").length;

  return (
    <>
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#E2E0D8] bg-white p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
                Personal Adherence • {activeTrainee.trainee_id}
              </span>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-[#14181F]">
                My Training Progress
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-4 py-2.5">
                <div className="text-[11px] font-medium text-[#525866]">
                  My Adherence
                </div>
                <div className="text-xl font-bold tabular-nums text-[#15803D]">
                  {activeTrainee.adherence_rate}%
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-4 py-2.5">
                <div className="text-[11px] font-medium text-[#525866]">
                  Current Streak
                </div>
                <div className="flex items-center gap-1 text-xl font-bold tabular-nums text-[#14181F]">
                  <Flame className="h-4 w-4 text-[#D97706]" />
                  {activeTrainee.streak_days}d
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-4 py-2.5">
                <div className="text-[11px] font-medium text-[#525866]">
                  Logged Sessions
                </div>
                <div className="text-xl font-bold tabular-nums text-[#14181F]">
                  {myCompleted}{" "}
                  <span className="text-sm font-medium text-[#B91C1C]">
                    / {myMissed} missed
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Personal Weekly Charts */}
        <ProgressCharts weeklyAdherence={weeklyAdherence} />

        {/* Personal Session History Only */}
        <section className="rounded-2xl border border-[#E2E0D8] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E0D8] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#14181F]">
                My Session History
              </h2>
              <p className="text-xs text-[#525866]">
                Showing only your personal check-ins for{" "}
                {activeTrainee.trainee_id}.
              </p>
            </div>
            <Link
              href="/trainee"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Active Workout</span>
            </Link>
          </div>

          <StaggerList className="mt-4 space-y-3">
            {myLogs.length === 0 && (
              <p className="text-sm text-[#525866]">No session history yet.</p>
            )}
            {myLogs.map((log) => (
              <StaggerItem
                key={log.id}
                className="flex flex-col gap-2 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/60 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#14181F]">
                      {log.day_label} • {log.plan_version}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        log.status === "Completed"
                          ? "bg-[#DCFCE7] text-[#15803D]"
                          : "bg-[#FEE2E2] text-[#B91C1C]"
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[#525866]">
                    <span className="font-mono tabular-nums">{log.date}</span>
                    <span className="font-mono tabular-nums">
                      {log.completed_exercises}/{log.total_exercises} exercises
                    </span>
                    {log.feedback ? (
                      <span>
                        Load:{" "}
                        <strong className="text-[#14181F]">
                          {log.feedback.difficulty_rating}
                        </strong>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div>
                  {log.trainer_reviewed ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#E8F1EC] px-3 py-1.5 text-xs font-semibold text-[#1B4332]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Coach Reviewed
                    </span>
                  ) : (
                    <span className="rounded-lg bg-[#FEF3C7] px-3 py-1.5 text-xs font-semibold text-[#D97706]">
                      Awaiting Coach Review
                    </span>
                  )}
                </div>
              </StaggerItem>
            ))}
          </StaggerList>
        </section>
      </div>
    </>
  );
}

export default workspacePage(TraineeProgressPage);
