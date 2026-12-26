"use client";
import { workspacePage } from "@/components/layout/AppShell";
import { adherenceLabel } from "@/lib/schemas";

import Link from "next/link";
import { ProgressCharts } from "@/components/DeferredCharts";

import { ArrowLeft, CheckCircle2 } from "lucide-react";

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
        <section className="profile-header">
        <div>
          <span className="eyebrow">Personal adherence · {activeTrainee.trainee_id}</span>
          <h1 className="page-title mt-1">My training progress</h1>
        </div>
        <div className="profile-stats sm:grid-cols-[auto_auto_auto]">
          <div>
            Adherence
            <strong>{adherenceLabel(activeTrainee.adherence_rate)}</strong>
          </div>
          <div>
            Current streak
            <strong>{activeTrainee.streak_days}d</strong>
          </div>
          <div>
            Logged sessions
            <strong>
              {myCompleted}{" "}
              <span className="text-sm font-medium text-status-alert">
                / {myMissed} missed
              </span>
            </strong>
          </div>
        </div>
      </section>

        {/* Personal Weekly Charts */}
        {weeklyAdherence.some((w) => w.scheduled) ? (
          <ProgressCharts weeklyAdherence={weeklyAdherence} />
        ) : (
          <p className="panel p-5 text-sm text-secondary-text">No workouts scheduled in the last six weeks.</p>
        )}

        {/* Personal Session History Only */}
        <section className="panel p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
            <div>
              <h2 className="text-base font-bold text-ink">
                Session history
              </h2>
              <p className="text-xs text-secondary-text">
                Your check-ins for{" "}
                {activeTrainee.trainee_id}.
              </p>
            </div>
            <Link
              href="/trainee"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to workout</span>
            </Link>
          </div>

          <StaggerList className="divide-y divide-hairline">
            {myLogs.length === 0 && (
              <p className="text-sm text-secondary-text">No sessions logged yet.</p>
            )}
            {myLogs.map((log) => (
              <StaggerItem
                key={log.id}
                className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {log.day_label} • {log.plan_version}
                    </span>
                    <span
                      className={`rounded px-2.5 py-0.5 text-xs font-semibold ${
                        log.status === "Completed"
                          ? "bg-surface-muted text-status-active"
                          : "bg-alert-soft text-status-alert"
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-secondary-text">
                    <span className="tabular-nums">{log.date}</span>
                    <span className="tabular-nums">
                      {log.completed_exercises}/{log.total_exercises} exercises
                    </span>
                    {log.feedback ? (
                      <span>
                        Load:{" "}
                        <strong className="text-ink">
                          {log.feedback.difficulty_rating}
                        </strong>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div>
                  {log.trainer_reviewed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Coach reviewed
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-status-draft">
                      Awaiting coach review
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
