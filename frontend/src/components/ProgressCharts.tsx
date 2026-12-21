"use client";
import { ClipboardList, TrendingUp } from "lucide-react";
import type { WeeklyAdherencePoint } from "@/lib/schemas";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
export default function ProgressCharts({
  weeklyAdherence,
}: {
  weeklyAdherence: WeeklyAdherencePoint[];
}) {
  if (!weeklyAdherence.some((w) => w.scheduled))
    return (
      <div className="panel p-6">
        <h2 className="font-bold">Weekly progress</h2>
        <p className="mt-1 text-sm text-secondary-text">
          Charts will appear here after the first scheduled sessions.
        </p>
      </div>
    );
  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-[#E2E0D8] bg-white p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#14181F]">
              Completed and missed sessions
            </h2>
            <p className="text-xs text-[#525866]">
              Weekly totals for approved workouts
            </p>
          </div>
          <ClipboardList className="h-4 w-4 text-[#1B4332]" />
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyAdherence} barGap={6}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E0D8" />
              <XAxis
                dataKey="week"
                tick={{ fill: "#525866", fontSize: 12 }}
                axisLine={{ stroke: "#E2E0D8" }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "#525866", fontSize: 12 }}
                axisLine={{ stroke: "#E2E0D8" }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#14181F",
                  border: "none",
                  borderRadius: "10px",
                  color: "#F7F6F2",
                  fontSize: "12px",
                }}
              />
              <Bar
                dataKey="completed"
                name="Completed"
                fill="#1B4332"
                radius={[6, 6, 0, 0]}
              />
              <Bar
                dataKey="missed"
                name="Missed"
                fill="#B91C1C"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2E0D8] bg-white p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#14181F]">
              Weekly adherence
            </h2>
            <p className="text-xs text-[#525866]">
              Percentage of scheduled sessions completed
            </p>
          </div>
          <TrendingUp className="h-4 w-4 text-[#15803D]" />
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={weeklyAdherence}>
              <defs>
                <linearGradient
                  id="trainerAdherenceGrad"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="5%" stopColor="#15803D" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#15803D" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E0D8" />
              <XAxis
                dataKey="week"
                tick={{ fill: "#525866", fontSize: 12 }}
                axisLine={{ stroke: "#E2E0D8" }}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: "#525866", fontSize: 12 }}
                axisLine={{ stroke: "#E2E0D8" }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#14181F",
                  border: "none",
                  borderRadius: "10px",
                  color: "#F7F6F2",
                  fontSize: "12px",
                }}
              />
              <Area
                type="monotone"
                dataKey="adherence_pct"
                name="Adherence %"
                stroke="#15803D"
                strokeWidth={2.5}
                fill="url(#trainerAdherenceGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
