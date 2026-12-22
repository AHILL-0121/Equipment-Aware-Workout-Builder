"use client";
import { workspacePage } from "@/components/layout/AppShell";

import Link from "next/link";
import { ProgressCharts } from "@/components/DeferredCharts";

import { AlertTriangle, ArrowUpRight, CheckCircle2 } from "lucide-react";

import {
  StaggerItem,
  StaggerList,
  TactileButton,
} from "@/components/motion/MotionPrimitives";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";

function TrainerProgressPage() {
  const { weeklyAdherence, sessionLogs, trainees, markFeedbackReviewed } =
    useCoachPlan();

  const totalCompleted = weeklyAdherence.reduce(
    (sum, item) => sum + item.completed,
    0,
  );
  const scheduled = weeklyAdherence.reduce(
    (sum, item) => sum + item.scheduled,
    0,
  );
  const overallAdherence = scheduled
    ? Math.round((100 * totalCompleted) / scheduled)
    : 0;
  const totalMissed = weeklyAdherence.reduce(
    (sum, item) => sum + item.missed,
    0,
  );

  const unreviewedCount = sessionLogs.filter(
    (l) => !l.trainer_reviewed && l.feedback,
  ).length;

  return (
    <>
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#E2E0D8] bg-white p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
                Training overview
              </span>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-[#14181F]">
                Progress and feedback
              </h1>
            </div>

            <div className="flex flex-wrap gap-3">
              <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-4 py-2.5">
                <div className="text-[11px] font-medium text-[#525866]">
                  6-Week Adherence
                </div>
                <div className="text-xl font-bold tabular-nums text-[#15803D]">
                  {overallAdherence}%
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-4 py-2.5">
                <div className="text-[11px] font-medium text-[#525866]">
                  Completed / Missed
                </div>
                <div className="text-xl font-bold tabular-nums text-[#14181F]">
                  {totalCompleted}{" "}
                  <span className="text-sm font-medium text-[#B91C1C]">
                    / {totalMissed}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-4 py-2.5">
                <div className="text-[11px] font-medium text-[#525866]">
                  Pending Feedback
                </div>
                <div className="text-xl font-bold tabular-nums text-[#D97706]">
                  {unreviewedCount}
                </div>
              </div>
            </div>
          </div>
        </section>

        <ProgressCharts weeklyAdherence={weeklyAdherence} />

        {/* Trainer Review Queue */}
        <section className="rounded-2xl border border-[#E2E0D8] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E0D8] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#14181F]">
                Session history
              </h2>
              <p className="text-xs text-[#525866]">
                Inspect joint discomfort alerts and mark feedback reviewed.
              </p>
            </div>
            <Link
              href="/trainer/builder"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] hover:underline"
            >
              <span>Adjust Plans in Builder</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <StaggerList className="mt-4 space-y-3">
            {sessionLogs.length === 0 && (
              <p className="text-sm text-[#525866]">No session history yet.</p>
            )}
            {sessionLogs.map((log) => {
              const trainee = trainees.find(
                (t) => t.trainee_id === log.trainee_id,
              );
              const hasJointFlag =
                log.feedback && log.feedback.joint_discomfort !== "none";

              return (
                <StaggerItem
                  key={log.id}
                  className="flex flex-col gap-3 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2]/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#14181F]">
                        {trainee?.name ?? log.trainee_id} ({log.trainee_id})
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-[#525866]">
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
                      {hasJointFlag ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#D97706]">
                          <AlertTriangle className="h-3 w-3" />
                          {log.feedback?.joint_discomfort}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[#525866]">
                      <span className="font-mono tabular-nums">{log.date}</span>
                      <span className="font-mono tabular-nums">
                        {log.completed_exercises}/{log.total_exercises}{" "}
                        exercises
                      </span>
                      {log.feedback ? (
                        <span>
                          Load:{" "}
                          <strong className="text-[#14181F]">
                            {log.feedback.difficulty_rating}
                          </strong>{" "}
                          • {log.feedback.note_category}{" "}
                          {log.feedback.request_alternative &&
                            " / Alternative requested"}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    {!log.feedback ? null : log.trainer_reviewed ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#E8F1EC] px-3 py-1.5 text-xs font-semibold text-[#1B4332]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Reviewed
                      </span>
                    ) : (
                      <TactileButton
                        onClick={() => markFeedbackReviewed(log.id)}
                        className="rounded-lg bg-[#14181F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B4332]"
                      >
                        Mark Reviewed
                      </TactileButton>
                    )}
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        </section>
      </div>
    </>
  );
}

export default workspacePage(TrainerProgressPage);
