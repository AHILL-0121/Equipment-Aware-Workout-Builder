import {
  ArrowUpRight,
  AlertTriangle,
} from "lucide-react";
import { adherenceLabel } from "@/lib/schemas";
import type { ProgressReport, Person } from "@/lib/trainerProgress";
import { useState } from "react";

const format = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export const dateLabel = (date: string | null) =>
  date ? format.format(new Date(date)) : "—";

function Profile({ person: p }: { person: Person }) {
  const initials = p.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
  return (
    <div className="flex items-center gap-3 min-w-0">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-muted text-sm font-semibold text-brand"
      >
        {initials}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-bold text-[14px]">
          {p.name}
          {p.attention && (
            <span
              title="Missed sessions or pending feedback"
              className="text-status-draft"
            >
              <AlertTriangle size={14} aria-label="Needs attention" />
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-secondary-text">
          {p.is_active ? (
            <>
              <span className="capitalize">{p.goal}</span> ·{" "}
              {p.version_number
                ? "Plan v" +
                  p.version_number +
                  (p.status === "PAUSED" ? " (paused)" : "")
                : "No plan"}
            </>
          ) : (
            "Inactive"
          )}
        </p>
      </div>
    </div>
  );
}

function Distribution({
  stats: s,
}: {
  stats: ProgressReport["summary"] | Person;
}) {
  return (
    <div
      className="flex h-1.5 overflow-hidden rounded-full bg-surface-muted"
      aria-hidden
    >
      {!!s.scheduled && (
        <>
          <span
            style={{ width: (100 * s.completed) / s.scheduled + "%" }}
            className="bg-brand-hover"
          />
          <span
            style={{ width: (100 * s.missed) / s.scheduled + "%" }}
            className="bg-status-alert"
          />
          <span
            style={{ width: (100 * s.upcoming) / s.scheduled + "%" }}
            className="bg-status-draft"
          />
        </>
      )}
    </div>
  );
}

export function Summary({
  report,
  individual,
}: {
  report: ProgressReport;
  individual: boolean;
}) {
  const s = report.summary,
    person = individual ? report.trainees[0] : null;
  return (
    <>
      {person && (
        <section className="panel flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4 text-sm">
          <Profile person={person} />
          <span className="text-xs font-mono text-secondary-text">
            {person.trainee_id}
          </span>
          <div className="text-xs text-secondary-text sm:ml-auto">
            Last completed{" "}
            <b className="block mt-1 text-ink">
              {dateLabel(person.last_completed)}
            </b>
          </div>
          <div className="text-xs text-secondary-text">
            Last activity{" "}
            <b className="block mt-1 text-ink">
              {dateLabel(person.last_activity)}
            </b>
          </div>
          {person.discomfort > 0 && (
            <span className="rounded-md bg-draft-soft px-3 py-2 text-xs font-semibold text-status-draft">
              {person.discomfort} joint discomfort{" "}
              {person.discomfort === 1 ? "report" : "reports"}
            </span>
          )}
        </section>
      )}
      <section
        aria-label="Progress summary"
        className="grid grid-cols-2 xl:grid-cols-[1fr_1fr_1.65fr_1fr] gap-px overflow-hidden rounded-md border border-hairline bg-hairline text-[13px] font-medium tabular-nums"
      >
        <div className="bg-brand text-white p-4 sm:p-5">
          <div className="flex justify-between items-center">
            Adherence
          </div>
          <p className="my-2 font-display text-2xl font-semibold sm:text-3xl">
            {adherenceLabel(s.adherence_pct)}
          </p>
          <span className="text-surface-muted">
            {s.adherence_pct === null
              ? "No activity"
              : s.completed + " of " + (s.completed + s.missed) + " eligible"}
          </span>
        </div>
        <div className="bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-1 text-secondary-text">
            {person ? "Completed" : "Assigned trainees"}
          </div>
          <p className="my-2 font-display text-2xl font-semibold sm:text-3xl">
            {person ? s.completed : s.assigned}
          </p>
          <span className="text-secondary-text">
            {person ? "Of " + s.scheduled + " scheduled" : s.active + " active"}
          </span>
        </div>
        <div className="bg-surface p-4 sm:p-5 col-span-2 xl:col-span-1 max-xl:order-last">
          <div className="flex items-center justify-between text-secondary-text">
            Scheduled sessions
          </div>
          <div className="my-2 flex items-center gap-4">
            <b className="text-2xl font-semibold sm:text-3xl">{s.scheduled}</b>
            <div className="grow">
              <Distribution stats={s} />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <span className="text-brand-hover">
              <b>{s.completed}</b> completed
            </span>
            <span className="text-status-alert">
              <b>{s.missed}</b> missed
            </span>
            <span className="text-secondary-text">
              <b>{s.upcoming}</b> upcoming
            </span>
          </div>
        </div>
        <div className="bg-surface p-4 sm:p-5 max-xl:col-span-2 max-xl:flex max-xl:items-center max-xl:gap-3">
          <div className="flex items-center justify-between gap-2 text-secondary-text">
            Pending feedback
          </div>
          <p className="xl:my-2 font-display text-xl xl:text-3xl font-semibold">
            {s.pending}
          </p>
          <span className="text-secondary-text max-xl:ml-auto">
            {person
              ? s.pending
                ? "Awaiting review"
                : "Up to date"
              : s.attention + " need attention"}
          </span>
        </div>
      </section>
    </>
  );
}

const sortOptions = {
  name: "Name",
  highest: "Highest adherence",
  lowest: "Lowest adherence",
  completed: "Most completed sessions",
  missed: "Most missed sessions",
  pending: "Pending feedback",
};
type Sort = keyof typeof sortOptions;
function compare(a: Person, b: Person, key: Sort) {
  if (key === "name") return a.name.localeCompare(b.name);
  if (key === "highest" || key === "lowest") {
    if (a.adherence_pct === null || b.adherence_pct === null)
      return (
        Number(a.adherence_pct === null) - Number(b.adherence_pct === null)
      );
    return (a.adherence_pct - b.adherence_pct) * (key === "highest" ? -1 : 1);
  }
  return b[key] - a[key];
}

export function Comparison({
  people,
  select,
}: {
  people: Person[];
  select: (id: string) => void;
}) {
  const [sort, setSort] = useState<Sort>("name");
  return (
    <section aria-label="Trainee comparison" className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="font-bold">Trainee comparison</h2>
          <p className="text-xs mt-1 text-secondary-text">
            Attention indicates a missed session or feedback awaiting review.
          </p>
        </div>
        <select
          className="field sm:!w-auto"
          aria-label="Sort trainees"
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
        >
          {Object.entries(sortOptions).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {!people.length && (
        <p className="p-5 text-sm text-secondary-text">
          No trainees to display.
        </p>
      )}
      <div className="max-h-[32rem] overflow-y-auto">
        {[...people]
          .sort((a, b) => compare(a, b, sort))
          .map((p) => (
            <article
              key={p.trainee_id}
              data-progress-row={p.trainee_id}
              className="grid items-center gap-x-4 gap-y-3 grid-cols-2 border-t border-hairline px-5 py-4 text-xs tabular-nums hover:bg-surface-muted/40 xl:grid-cols-[1.45fr_1.35fr_1fr_1fr_.7fr_auto]"
            >
              <div className="max-xl:col-span-2">
                <Profile person={p} />
              </div>
              {p.is_active ? (
                <>
                  <div className="max-sm:col-span-2">
                    <p className="mb-1 font-bold">{p.scheduled} scheduled</p>
                    <p className="text-xs text-secondary-text">
                      <span className="text-brand-hover">{p.completed} done</span>{" "}
                      ·{" "}
                      <span className="text-status-alert">{p.missed} missed</span>{" "}
                      · {p.upcoming} upcoming
                    </p>
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-secondary-text">Adherence</span>
                      <b>{adherenceLabel(p.adherence_pct)}</b>
                    </div>
                    {p.adherence_pct !== null ? (
                      <div
                        role="meter"
                        aria-label={p.name + " adherence"}
                        aria-valuenow={p.adherence_pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        title={
                          p.completed +
                          " of " +
                          (p.completed + p.missed) +
                          " eligible sessions completed"
                        }
                        className="h-1.5 rounded-full bg-surface-muted"
                      >
                        <div
                          className="h-full rounded-full bg-brand-hover"
                          style={{ width: p.adherence_pct + "%" }}
                        />
                      </div>
                    ) : (
                      <span className="text-secondary-text">No activity</span>
                    )}
                  </div>
                  <div>
                    <span className="text-secondary-text">Last completed</span>
                    <p className="mt-1 font-semibold">
                      {dateLabel(p.last_completed)}
                    </p>
                  </div>
                  <div>
                    <span className="text-secondary-text">Pending</span>
                    <p className="font-bold mt-1">{p.pending}</p>
                  </div>
                  <button
                    className="btn-quiet !px-2.5 !text-xs"
                    aria-label={"View progress for " + p.name}
                    onClick={() => select(p.trainee_id)}
                  >
                    View progress
                    <ArrowUpRight size={14} />
                  </button>
                </>
              ) : (
                <span className="col-span-2 text-secondary-text">
                  Progress unavailable while inactive.
                </span>
              )}
            </article>
          ))}
      </div>
    </section>
  );
}
