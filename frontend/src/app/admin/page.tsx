"use client";
import { workspacePage } from "@/components/layout/AppShell";
import Link from "next/link";
import {
  ArrowUpRight,
  Users,
  UserCheck,
  UserRoundMinus,
  Dumbbell,
  ShieldCheck,
  History,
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
    ["Trainers", counts?.trainers, ShieldCheck, "role=trainer"],
    ["Trainees", counts?.trainees, Users, "role=trainee"],
    ["Active accounts", counts?.active, UserCheck, "status=active"],
    ["Inactive accounts", counts?.inactive, UserRoundMinus, "status=inactive"],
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
          <Users size={16} />
          Manage people
          <ArrowUpRight size={15} />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(([title, value, Icon, query]) => (
          <Link
            key={title}
            href={"/admin/users?" + query}
            className="panel group flex flex-col justify-between gap-5 p-4 transition-colors hover:border-[#2D6A4F] sm:p-5"
          >
            <div className="flex items-center justify-between">
              <div className="grid size-10 place-items-center rounded-xl bg-[#E8F1EC] text-brand">
                <Icon size={20} />
              </div>
              <ArrowUpRight
                className="text-[#9aa19b] group-hover:text-brand"
                size={17}
              />
            </div>
            <div>
              <p className="text-[32px] font-bold leading-none tabular-nums">
                {value ?? "—"}
              </p>
              <p className="mt-2 text-[13px] font-semibold text-secondary-text">
                {title}
              </p>
            </div>
          </Link>
        ))}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1.1fr_1fr]">
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-4 bg-brand p-5 text-white sm:p-6">
            <div>
              <Dumbbell size={25} className="mb-5 text-[#ade3c2]" />
              <h2 className="text-xl font-bold">Equipment availability</h2>
              <p className="mt-1.5 text-sm text-[#d2eade]">
                {gear.length
                  ? available + " of " + gear.length + " stations available"
                  : "No stations registered"}
              </p>
            </div>
            <div className="relative grid size-24 shrink-0 place-items-center">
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
                  stroke="#a8e3bb"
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
                className="flex items-center justify-between gap-2 py-3 text-[13px]"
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
              className="flex items-center gap-1 py-4 text-sm font-bold text-brand"
              href="/admin/equipment"
            >
              Manage equipment <ArrowUpRight size={15} />
            </Link>
          </div>
        </section>
        <section className="panel p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <History size={19} />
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
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[#2d6a4f]" />
                <div>
                  <p className="text-[13px] font-semibold">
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
