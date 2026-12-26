"use client";
import { workspacePage } from "@/components/layout/AppShell";

import React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Search,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

import {
  AnimatedStatusBadge,
  HoverLiftCard,
  PersonaAvatar,
  StaggerItem,
  StaggerList,
} from "@/components/motion/MotionPrimitives";
import { getProfileImage } from "@/lib/media";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import {
  adherenceLabel,
  EXPERIENCE_LABELS,
  GENDER_LABELS,
  GOAL_LABELS,
  RESTRICTION_LABELS,
} from "@/lib/schemas";

const TraineeIntakeForm = dynamic(
  () =>
    import("@/components/trainer/TraineeIntakeForm").then(
      (m) => m.TraineeIntakeForm,
    ),
  {
    loading: () => (
      <div
        role="status"
        aria-label="Loading training preferences"
        className="panel h-64 animate-pulse"
      />
    ),
  },
);

function TrainerPortalPage() {
  const [search, setSearch] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const {
    trainer,
    trainees,
    activeTrainee,
    setActiveTraineeId,
    activePlans,
    draftPlans,
    pending_feedback: pendingFeedbackCount,
    adherence_pct,
  } = useCoachPlan();

  const visible = trainees.filter(
    (t) =>
      (!pending || draftPlans[t.trainee_id]) &&
      [t.name, t.username, t.trainee_id].some((field) =>
        field?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );

  return (
    <>
      <div className="space-y-6">
        <section>
          <div className="profile-header">
            <div className="flex items-center gap-4">
              <PersonaAvatar
                src={getProfileImage("trainer", trainer.gender)}
                alt={`${trainer.name} profile`}
                initials={trainer.initials}
                fallbackTag="TRAINER"
                size="banner"
                accent="emerald"
              />
              <div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-secondary-text">
                  <span className="eyebrow">{trainer.id} · Trainer</span>
                  <span>{trainer.facility}</span>
                </div>
                <h1 className="page-title my-1">{trainer.name}</h1>
                <p className="text-sm text-secondary-text">
                  {trainer.title} · {trainer.credentials}
                </p>
              </div>
            </div>
            <div className="profile-stats shrink-0">
              <div>
                Trainees
                <strong>{trainer.active_caseload}</strong>
              </div>
              <div>
                Feedback
                <strong>{pendingFeedbackCount}</strong>
              </div>
              <div>
                Adherence
                <strong>{adherenceLabel(adherence_pct)}</strong>
              </div>
            </div>
          </div>
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold tracking-tight">
              Assigned trainees
            </h2>
            {activeTrainee &&
              visible.some(
                (t) => t.trainee_id === activeTrainee.trainee_id,
              ) && (
                <Link href="/trainer/builder" className="btn">
                  {draftPlans[activeTrainee.trainee_id]
                    ? "Review draft"
                    : "Open builder"}{" "}
                  · {activeTrainee.name}
                  <ArrowUpRight size={16} />
                </Link>
              )}
          </div>
          {trainees.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <label className="relative min-w-0 grow basis-60">
                <Search
                  className="absolute top-3.5 left-4 text-secondary-text"
                  size={17}
                />
                <input
                  type="search"
                  className="field pl-11"
                  aria-label="Search trainees"
                  placeholder="Search by name, username or ID"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <button
                aria-pressed={pending}
                className={pending ? "btn" : "btn-quiet"}
                onClick={() => setPending(!pending)}
              >
                Pending approval · {Object.keys(draftPlans).length}
              </button>
              <Link className="btn-quiet" href="/trainer/progress">
                Feedback · {pendingFeedbackCount}
              </Link>
            </div>
          )}
          {!visible.length && (
            <p className="panel p-6 text-sm text-secondary-text">
              {trainees.length
                ? pending && !search
                  ? "No drafts need approval."
                  : "No matching trainees. Try another name or clear the filters."
                : "No trainees assigned yet. Your gym admin can assign them to you."}
            </p>
          )}
          <StaggerList className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-4">
            {visible.map((trainee) => {
              const isSelected =
                trainee.trainee_id === activeTrainee?.trainee_id;
              const plan =
                draftPlans[trainee.trainee_id] ??
                activePlans[trainee.trainee_id];
              return (
                <StaggerItem key={trainee.trainee_id}>
                  <HoverLiftCard className="h-full">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setActiveTraineeId(trainee.trainee_id)}
                      className={`h-full w-full text-left rounded-md border p-4 transition-colors ${
                        isSelected
                          ? "border-brand bg-surface-muted"
                          : "border-hairline bg-surface hover:border-brand-hover"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <PersonaAvatar
                            src={getProfileImage("trainee", trainee.gender)}
                            alt={`${trainee.name} (${trainee.gender}) trainee profile`}
                            initials={trainee.initials}
                            fallbackTag="TRAINEE"
                            size="md"
                            accent={isSelected ? "emerald" : "ink"}
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-base text-ink">
                                {trainee.name}
                              </span>
                              <span className="text-xs text-secondary-text">
                                {trainee.trainee_id}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[13px] text-secondary-text">
                              {GENDER_LABELS[trainee.gender]} •{" "}
                              {EXPERIENCE_LABELS[trainee.experience_level]} •{" "}
                              {GOAL_LABELS[trainee.goals].split(" ")[0]}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums text-status-active">
                          {adherenceLabel(trainee.adherence_rate)}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {trainee.restrictions.length > 0
                          ? trainee.restrictions.map((r) => (
                              <span
                                key={r}
                                className="inline-flex items-center gap-1 rounded bg-alert-soft px-2 py-0.5 text-xs font-semibold text-status-alert"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                {RESTRICTION_LABELS[r]}
                              </span>
                            ))
                          : trainee.restriction_data_confirmed && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-active">
                                <CheckCircle2 className="h-3 w-3" />
                                No restrictions
                              </span>
                            )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                        {!trainee.restriction_data_confirmed ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-alert">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Review screening
                          </span>
                        ) : plan ? (
                          <AnimatedStatusBadge
                            status={plan.status}
                            version={plan.version}
                          />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-secondary-text">
                            <ShieldCheck className="h-3.5 w-3.5 text-status-active" />
                            Ready for a draft
                          </span>
                        )}

                        <span className="text-xs tabular-nums text-secondary-text">
                          {trainee.days_per_week}d/wk
                        </span>
                      </div>
                    </button>
                  </HoverLiftCard>
                </StaggerItem>
              );
            })}
          </StaggerList>
        </section>

        {activeTrainee &&
        visible.some((t) => t.trainee_id === activeTrainee.trainee_id) ? (
          <TraineeIntakeForm key={activeTrainee.trainee_id} />
        ) : null}
      </div>
    </>
  );
}

export default workspacePage(TrainerPortalPage);
