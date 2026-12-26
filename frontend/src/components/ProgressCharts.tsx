"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { WeeklyAdherencePoint } from "@/lib/schemas";

const tick = { fill: "#60675F", fontSize: 12 };
const tooltip = { border: "1px solid #D2D6C9", borderRadius: 4, fontSize: 13 };
export default function ProgressCharts({
  weeklyAdherence: data,
}: {
  weeklyAdherence: WeeklyAdherencePoint[];
}) {
  const eligible = data.some((w) => w.adherence_pct !== null);
  const x = (
    <XAxis
      dataKey="week"
      tick={tick}
      axisLine={false}
      tickLine={false}
      minTickGap={12}
      padding={{ left: 12, right: 20 }}
    />
  );
  return (
    <section
      className="grid gap-4 lg:grid-cols-2"
      aria-label="Weekly performance"
    >
      <div className="panel min-w-0 p-4 sm:p-5">
        <h2 className="font-bold">Weekly sessions</h2>
        <p className="mt-1 mb-4 text-[13px] text-secondary-text">
          Each date marks the start of a week.
        </p>
        <div className="h-56 text-[13px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              barGap={3}
              maxBarSize={24}
              margin={{ right: 12, top: 8 }}
            >
              <CartesianGrid
                vertical={false}
                strokeDasharray="2 4"
                stroke="#D2D6C9"
              />
              {x}
              <YAxis
                tick={tick}
                allowDecimals={false}
                width={32}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={tooltip}
                cursor={{ fill: "#F6F4ED" }}
                labelFormatter={(_, items) =>
                  items.length
                    ? items[0].payload.week +
                      " · " +
                      items[0].payload.scheduled +
                      " scheduled"
                    : ""
                }
              />
              <Legend iconType="circle" iconSize={8} />
              <Bar
                isAnimationActive={false}
                name="Completed"
                dataKey="completed"
                fill="#34654A"
                radius={[2, 2, 0, 0]}
              />
              <Bar
                isAnimationActive={false}
                name="Missed"
                dataKey="missed"
                fill="#993D30"
                radius={[2, 2, 0, 0]}
              />
              <Bar
                isAnimationActive={false}
                name="Upcoming"
                dataKey="upcoming"
                fill="#98702F"
                radius={[2, 2, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="panel min-w-0 p-4 sm:p-5">
        <h2 className="font-bold">Weekly adherence</h2>
        <p className="mt-1 mb-4 text-[13px] text-secondary-text">
          Completed sessions as a share of all completed and missed sessions.
        </p>
        <div className="h-56 text-[13px]">
          {eligible ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ right: 12, top: 8 }}>
                <CartesianGrid
                  vertical={false}
                  strokeDasharray="2 4"
                  stroke="#D2D6C9"
                />
                {x}
                <YAxis
                  tick={tick}
                  domain={[0, 100]}
                  unit="%"
                  width={46}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltip}
                  filterNull={false}
                  formatter={(value) =>
                    value == null ? "No activity" : value + "%"
                  }
                />
                <Legend iconType="plainline" />
                <Line
                  type="linear"
                  connectNulls={false}
                  name="Adherence"
                  dataKey="adherence_pct"
                  stroke="#34654A"
                  strokeWidth={2.5}
                  isAnimationActive={false}
                  dot={{ r: 3, strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="grid h-full place-items-center text-secondary-text">
              No eligible sessions in this period.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
