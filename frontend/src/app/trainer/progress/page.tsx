"use client";
import { useState, useEffect, useRef } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  AlertTriangle,
  Search,
  CheckCircle2,
} from "lucide-react";
import Link from "next/link";
import { ProgressCharts } from "@/components/DeferredCharts";
import { workspacePage } from "@/components/layout/AppShell";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import {
  defaults,
  progressOptions,
  type ProgressReport,
} from "@/lib/trainerProgress";
import { Comparison, Summary, dateLabel } from "./Overview";

function History({
  report,
  changePage,
  individual,
}: {
  report: ProgressReport;
  changePage: (page: number) => void;
  individual: boolean;
}) {
  const { markFeedbackReviewed, setActiveTraineeId } = useCoachPlan();
  const [busy, setBusy] = useState("");
  async function review(id: string) {
    setBusy(id);
    try {
      await markFeedbackReviewed(id);
    } finally {
      setBusy("");
    }
  }
  const pages = Math.ceil(report.total / report.size);
  return (
    <section className="panel p-5" aria-label="Session history">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">
          Session history{" "}
          <span className="ml-1 text-sm font-medium text-secondary-text">
            ({report.total})
          </span>
        </h2>
        <Link
          onClick={() => {
            if (individual) setActiveTraineeId(report.trainees[0].trainee_id);
          }}
          className="inline-flex gap-1 text-sm text-brand font-bold"
          href="/trainer/builder"
        >
          Edit in workout builder
          <ArrowUpRight size={16} />
        </Link>
      </div>
      {!report.history.length && (
        <p className="mt-3 text-sm text-secondary-text">
          No completed or missed sessions for these dates.
        </p>
      )}
      <div className="mt-4 divide-y divide-hairline border-t border-hairline">
        {report.history.map((h) => {
          const f = h.feedback,
            done = h.status === "Completed";
          return (
            <article
              key={h.id}
              className="flex flex-wrap items-center justify-between gap-3 py-4 text-[13px]"
            >
              <div className="min-w-0 flex-1 basis-64">
                <div className="flex flex-wrap items-center gap-2">
                  <time
                    dateTime={h.date}
                    className="font-semibold text-secondary-text"
                  >
                    {dateLabel(h.date)}
                  </time>
                  {!individual && (
                    <b className="text-sm">
                      {h.name} · {h.trainee_id}
                    </b>
                  )}
                  <span
                    className={
                      "rounded px-2.5 py-1 font-semibold " +
                      (done
                        ? "bg-surface-muted text-brand"
                        : "bg-alert-soft text-status-alert")
                    }
                  >
                    {h.status}
                  </span>
                  {f && f.joint_discomfort !== "none" && (
                    <span className="inline-flex items-center gap-1 font-bold text-status-draft">
                      <AlertTriangle size={14} />
                      Joint discomfort ·{" "}
                      {f.joint_discomfort.replaceAll("_", " ")}
                    </span>
                  )}
                </div>
                <details className="mt-2 text-secondary-text">
                  <summary>
                    {h.day_label} · Plan {h.plan_version} ·{" "}
                    {done ? h.exercises.length : 0}/{h.exercises.length}{" "}
                    exercises
                  </summary>
                  <p className="mt-2">
                    Planned exercises · {h.exercises.join(", ")}
                  </p>
                  <p className="mt-1">
                    Completion is recorded for the whole workout.
                  </p>
                </details>
                {f && (
                  <p className="mt-2 leading-relaxed">
                    <b>Trainee feedback</b> ·{" "}
                    {f.difficulty_rating.replaceAll("_", " ")} ·{" "}
                    {f.note_category.replaceAll("_", " ")}
                    {f.request_alternative && " · Alternative requested"}
                  </p>
                )}
              </div>
              {f &&
                (h.trainer_reviewed ? (
                  <span className="inline-flex items-center gap-1 text-brand font-bold">
                    <CheckCircle2 size={16} />
                    Reviewed by trainer
                  </span>
                ) : (
                  <button
                    disabled={!!busy}
                    className="btn"
                    onClick={() => review(h.id)}
                  >
                    {busy === h.id ? "Saving…" : "Mark reviewed"}
                  </button>
                ))}
            </article>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between border-t border-hairline pt-4 text-xs font-semibold">
          <button
            className="btn-quiet"
            disabled={report.page <= 1}
            onClick={() => changePage(report.page - 1)}
          >
            Previous
          </button>
          <span>
            Page {report.page} of {pages}
          </span>
          <button
            className="btn-quiet"
            disabled={report.page >= pages}
            onClick={() => changePage(report.page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}

function TrainerProgressPage() {
  const { currentUser } = useCoachPlan();
  const [filters, setFilters] = useState(defaults);
  const historySection = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [custom, setCustom] = useState({ start: "", end: "" });
  const individual = !!filters.trainee_id;
  useEffect(() => {
    const q = search.trim();
    if (q === filters.q || individual) return;
    const timer = setTimeout(
      () => setFilters((old) => ({ ...old, q, page: 1 })),
      230,
    );
    return () => clearTimeout(timer);
  }, [search, filters.q, individual]);
  const valid =
    filters.period !== "custom" ||
    !!(
      filters.start &&
      filters.end &&
      filters.start <= filters.end &&
      Date.parse(filters.end) - Date.parse(filters.start) <= 3660 * 86400000
    );
  const query = useQuery({
    ...progressOptions(currentUser!.userId, filters),
    enabled: valid,
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  // Preserve the charts and table while paging within the same selection.
  const loading =
    query.isPending ||
    (query.isPlaceholderData &&
      (data?.filters.trainee_id !== filters.trainee_id ||
        data.filters.period !== filters.period ||
        data.filters.start !== filters.start ||
        data.filters.end !== filters.end ||
        data.filters.q !== filters.q));
  const choices = data?.choices ?? [];
  function select(trainee_id: string) {
    setSearch("");
    setFilters((old) => ({ ...old, trainee_id, page: 1, q: "" }));
  }
  function setPeriod(period: string) {
    const range =
      period === "custom"
        ? {
            start: custom.start || data?.start || "",
            end: custom.end || data?.end || "",
          }
        : { start: "", end: "" };
    if (period === "custom") setCustom(range);
    setFilters((old) => ({ ...old, period, ...range, page: 1 }));
  }
  const onPage = (page: number) => {
    setFilters((old) => ({ ...old, page }));
    historySection.current?.scrollIntoView({ block: "start" });
  };
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="eyebrow mb-1">Training overview</div>
          <h1 className="page-title">Progress and feedback</h1>
        </div>
        {individual && (
          <button className="btn-quiet" onClick={() => select("")}>
            <ArrowLeft size={16} />
            All trainees
          </button>
        )}
      </header>
      <section className="space-y-2" aria-label="Progress filters">
        <div className="flex flex-wrap items-end gap-3">
          {!individual && (
            <label className="min-w-0 grow basis-52">
              <span className="sr-only">Search trainee names</span>
              <span className="relative block">
                <Search
                  size={16}
                  className="absolute top-3.5 left-3 text-secondary-text"
                />
                <input
                  className="field !pl-9"
                  type="search"
                  maxLength={100}
                  value={search}
                  placeholder="Search trainee names"
                  onChange={(e) => setSearch(e.target.value)}
                />
              </span>
            </label>
          )}
          <label className="min-w-0 grow basis-52">
            <span className="sr-only">Trainee</span>
            <select
              aria-label="Trainee"
              className="field"
              value={filters.trainee_id}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">All trainees</option>
              {choices.map((t) => (
                <option
                  key={t.trainee_id}
                  value={t.trainee_id}
                  disabled={!t.is_active}
                >
                  {t.name} · {t.trainee_id}
                  {!t.is_active && " (inactive)"}
                </option>
              ))}
            </select>
          </label>
          <select
            className="field !w-auto grow basis-40"
            aria-label="Date range"
            value={filters.period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="6w">Last 6 weeks</option>
            <option value="all">All time</option>
            <option value="custom">Custom dates</option>
          </select>
        </div>
        {filters.period === "custom" && (
          <div className="flex flex-wrap gap-3">
            {(["start", "end"] as const).map((k) => (
              <label className="flex-1 min-w-36 text-xs font-bold" key={k}>
                {k === "start" ? "From" : "Through"}
                <input
                  className="field mt-1"
                  type="date"
                  value={custom[k]}
                  onChange={(e) => {
                    const range = { ...custom, [k]: e.target.value };
                    setCustom(range);
                    setFilters((old) => ({ ...old, ...range, page: 1 }));
                  }}
                />
              </label>
            ))}
          </div>
        )}
        <p className="text-xs text-secondary-text" role="status">
          {!valid
            ? "Choose a start and end date in order, up to ten years apart."
            : loading
              ? "Loading progress…"
              : data
                ? dateLabel(data.start) +
                  " – " +
                  dateLabel(data.end) +
                  " · Upcoming includes unlogged sessions today and future dates in this range."
                : ""}
        </p>
      </section>
      {valid &&
        (query.isError ? (
          <div className="panel p-5 text-sm" role="alert">
            Couldn’t load these results.{" "}
            <button className="btn-quiet" onClick={() => query.refetch()}>
              Retry
            </button>
          </div>
        ) : loading || !data ? (
          <div
            role="status"
            aria-label="Loading progress"
            className="space-y-4 animate-pulse"
          >
            <div className="panel h-32" />
            <div className="panel h-64" />
          </div>
        ) : !data.trainees.length ? (
          <p className="panel p-6 text-sm">
            {filters.q ? "No matching trainees." : "No trainees assigned yet."}
          </p>
        ) : (
          <>
            <Summary report={data} individual={individual} />
            {!individual && (
              <Comparison people={data.trainees} select={select} />
            )}
            {data.summary.scheduled ? (
              <ProgressCharts weeklyAdherence={data.weekly} />
            ) : (
              <p className="panel p-6 text-sm text-secondary-text">
                No workouts scheduled in this period. Charts will appear when
                workouts are scheduled.
              </p>
            )}
            <div
              ref={historySection}
              className="scroll-mt-24"
              aria-busy={query.isPlaceholderData}
            >
              {query.isPlaceholderData ? (
                <div role="status" className="panel animate-pulse h-96 p-5">
                  Loading sessions…
                </div>
              ) : (
                <History
                  report={data}
                  individual={individual}
                  changePage={onPage}
                />
              )}
            </div>
          </>
        ))}
    </div>
  );
}

export default workspacePage(TrainerProgressPage, { independent: true });
