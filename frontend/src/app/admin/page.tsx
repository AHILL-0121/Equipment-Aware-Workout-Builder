"use client";
import { workspacePage } from "@/components/layout/AppShell";
import Link from "next/link";
import {
  ArrowUpRight,
  CircleCheck,
  AlertTriangle,
} from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";

function Overview() {
  const {
    accountCounts: counts,
    equipmentInventory: gear,
    auditLogs,
  } = useCoachPlan();
  const available = gear.filter((item) => item.status === "Available").length;
  const stats = [
    ["Trainers", counts?.trainers, "role=trainer"],
    ["Trainees", counts?.trainees, "role=trainee"],
    ["Active accounts", counts?.active, "status=active"],
    ["Inactive accounts", counts?.inactive, "status=inactive"],
  ] as const;
  const ratio = gear.length ? available / gear.length : 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Gym operations</p>
          <h1 className="page-title">Gym overview</h1>
          <p className="mt-1.5 text-sm text-secondary-text">
            Trainer and trainee accounts, equipment and recent changes.
          </p>
        </div>
        <Link href="/admin/users" className="btn">
          Manage people
          <ArrowUpRight size={15} />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-px border-y border-hairline bg-hairline md:grid-cols-4">
        {stats.map(([title, value, query]) => (
          <Link
            key={title}
            href={"/admin/users?" + query}
            className="group flex items-start justify-between gap-1 bg-canvas py-4 pr-3 pl-4 transition-colors hover:bg-surface-muted focus-visible:z-10"
          >
            <div>
              <p className="text-sm font-medium text-secondary-text">{title}</p>
              <p className="mt-1 font-display text-[32px] leading-tight font-semibold tabular-nums">
                {value ?? "—"}
              </p>
            </div>
            <ArrowUpRight className="mt-0.5 text-brand-hover" size={16} />
          </Link>
        ))}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1.1fr_1fr]">
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-4 bg-brand p-5 text-white sm:p-6">
            <div>
              <h2 className="text-xl font-bold">Equipment availability</h2>
              <p className="mt-1.5 text-sm text-surface-muted">
                {gear.length
                  ? available + " of " + gear.length + " stations available"
                  : "No stations registered"}
              </p>
            </div>
            <div className="relative grid size-20 shrink-0 place-items-center">
              <svg
                viewBox="0 0 100 100"
                className="absolute -rotate-90"
                aria-hidden
              >
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke="#ffffff26"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  pathLength="100"
                  fill="none"
                  stroke="var(--ochre)"
                  strokeLinecap="round"
                  strokeWidth="8"
                  strokeDasharray={ratio * 100 + " 100"}
                />
              </svg>
              <b className="text-xl">
                {gear.length ? Math.round(ratio * 100) + "%" : "—"}
              </b>
            </div>
          </div>
          <div className="divide-y divide-hairline px-5">
            {gear.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 py-3 text-sm"
              >
                <span className="font-semibold">{item.label}</span>
                {item.status === "Available" ? (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-status-active">
                    <CircleCheck size={14} />
                    Available
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs font-semibold text-status-alert">
                    <AlertTriangle size={14} />
                    Out of service
                  </span>
                )}
              </div>
            ))}
            <Link
              className="flex items-center gap-1 py-4 text-sm font-bold text-brand underline-offset-4 hover:underline"
              href="/admin/equipment"
            >
              Manage equipment <ArrowUpRight size={15} />
            </Link>
          </div>
        </section>
        <section className="border-t border-hairline py-5 xl:px-3">
          <h2 className="font-semibold">
            Recent admin activity
          </h2>
          {!auditLogs.length && (
            <p className="mt-5 text-sm text-secondary-text">
              Account and catalogue changes will appear here.
            </p>
          )}
          <ol className="mt-3 divide-y divide-hairline">
            {auditLogs.map((row) => (
              <li key={row.id} className="flex items-start gap-3 py-3.5">
                <div>
                  <p className="text-sm font-semibold">
                    {row.summary.replaceAll("_", " ")}
                  </p>
                  <p className="mt-1 text-xs text-secondary-text">
                    {row.actor} ·{" "}
                    <time dateTime={row.timestamp}>
                      {new Date(row.timestamp).toLocaleString("en-GB", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

export default workspacePage(Overview);
