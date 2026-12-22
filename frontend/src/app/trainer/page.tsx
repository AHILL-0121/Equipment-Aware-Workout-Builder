"use client";
import { workspacePage } from "@/components/layout/AppShell";

import React from "react";
import Link from "next/link";
import {
  Search,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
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
import { TraineeIntakeForm } from "@/components/trainer/TraineeIntakeForm";
import {
  EXPERIENCE_LABELS,
  GENDER_LABELS,
  GOAL_LABELS,
  RESTRICTION_LABELS,
} from "@/lib/schemas";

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
    sessionLogs,
  } = useCoachPlan();

  const visible = trainees.filter(
    (t) =>
      (!pending || draftPlans[t.trainee_id]) &&
      [t.name, t.username, t.trainee_id].some((field) =>
        field?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const pendingFeedbackCount = sessionLogs.filter(
    (l) => !l.trainer_reviewed && l.feedback,
  ).length;

  const avgAdherence =
    trainees.length > 0
      ? Math.round(
          trainees.reduce((acc, t) => acc + t.adherence_rate, 0) /
            trainees.length,
        )
      : 0;

  return (
    <>
      <div className="space-y-6">
        <section className="overflow-hidden rounded-2xl border border-[#E2E0D8] bg-[#14181F] bg-athletic-grid p-4 sm:p-6 text-white">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-start gap-4 sm:items-center">
              <PersonaAvatar
                src={getProfileImage("trainer", trainer.gender)}
                alt={`${trainer.name} wearing TRAINER shirt`}
                initials={trainer.initials}
                fallbackTag="TRAINER"
                size="banner"
                accent="emerald"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#1B4332] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#86EFAC]">
                    {trainer.id} • TRAINER
                  </span>
                  <span className="text-xs text-[#9CA3AF]">
                    {trainer.facility}
                  </span>
                </div>
                <h1 className="mt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                  {trainer.name}
                </h1>
                <p className="mt-1 text-xs text-[#CBD5E1]">
                  {trainer.title} · {trainer.credentials}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              <div className="rounded-xl border border-white/10 bg-[#1D232D] px-4 py-3">
                <div className="text-[11px] font-medium text-[#9CA3AF]">
                  Trainees
                </div>
                <div className="mt-1 text-xl font-bold tabular-nums text-white">
                  {trainer.active_caseload}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#1D232D] px-4 py-3">
                <div className="text-[11px] font-medium text-[#9CA3AF]">
                  Feedback
                </div>
                <div className="mt-1 text-xl font-bold tabular-nums text-[#FCD34D]">
                  {pendingFeedbackCount}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#1D232D] px-4 py-3">
                <div className="text-[11px] font-medium text-[#9CA3AF]">
                  Adherence
                </div>
                <div className="mt-1 text-xl font-bold tabular-nums text-[#86EFAC]">
                  {avgAdherence}%
                </div>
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
                  <ClipboardCheck size={16} />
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
                  ? "All caught up. No drafts need approval."
                  : "No matching trainees. Try another name or clear the filters."
                : "Your roster is empty. Trainees will appear here when the admin assigns them to you."}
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
                      className={`h-full w-full text-left rounded-2xl border p-4 transition-all ${
                        isSelected
                          ? "border-[#1B4332] bg-white ring-2 ring-[#1B4332]/15"
                          : "border-[#E2E0D8] bg-white hover:border-[#C9C5B9]"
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
                              <span className="font-bold text-sm text-[#14181F]">
                                {trainee.name}
                              </span>
                              <span className="rounded bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#525866]">
                                {trainee.trainee_id}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#525866]">
                              {GENDER_LABELS[trainee.gender]} •{" "}
                              {EXPERIENCE_LABELS[trainee.experience_level]} •{" "}
                              {GOAL_LABELS[trainee.goals].split(" ")[0]}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-bold tabular-nums text-[#15803D]">
                          {trainee.adherence_rate}%
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {trainee.restrictions.length > 0
                          ? trainee.restrictions.map((r) => (
                              <span
                                key={r}
                                className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                {RESTRICTION_LABELS[r]}
                              </span>
                            ))
                          : trainee.restriction_data_confirmed && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                                <CheckCircle2 className="h-3 w-3" />
                                No restrictions
                              </span>
                            )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-[#E2E0D8] pt-3">
                        {!trainee.restriction_data_confirmed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B91C1C]">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Review screening
                          </span>
                        ) : plan ? (
                          <AnimatedStatusBadge
                            status={plan.status}
                            version={plan.version}
                          />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#525866]">
                            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" />
                            Ready for a draft
                          </span>
                        )}

                        <span className="font-mono text-[11px] tabular-nums text-[#525866]">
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
