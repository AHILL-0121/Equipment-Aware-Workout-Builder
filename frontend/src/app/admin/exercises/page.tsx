"use client";
import { workspacePage } from "@/components/layout/AppShell";

import { useQuery } from "@tanstack/react-query";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { exerciseOptions } from "@/lib/adminQueries";
import { CatalogueEditor } from "@/components/admin/CatalogueEditor";
import { useMemo, useState } from "react";
import { Dumbbell, Filter } from "lucide-react";

import {
  EQUIPMENT_LABELS,
  EQUIPMENT_TYPES,
  EXPERIENCE_LEVELS,
  EquipmentType,
  ExperienceLevel,
  InjuryRestriction,
  RESTRICTION_LABELS,
  RESTRICTIONS,
} from "@/lib/schemas";

function AdminExercisesPage() {
  const { dashboardPending } = useCoachPlan();
  const {
    data: EXERCISE_CATALOG = [],
    isPending,
    error,
    refetch,
  } = useQuery(exerciseOptions);
  const [query, setQuery] = useState("");
  const [selectedEquipment, setSelectedEquipment] = useState<
    EquipmentType | "all"
  >("all");
  const [selectedLevel, setSelectedLevel] = useState<ExperienceLevel | "all">(
    "all",
  );
  const [excludedRestrictions, setExcludedRestrictions] = useState<
    InjuryRestriction[]
  >([]);

  const filteredExercises = useMemo(() => {
    const term = query.trim().toLowerCase();
    return EXERCISE_CATALOG.filter((ex) => {
      if (!ex.name.toLowerCase().includes(term))
        return false;
      if (
        selectedEquipment !== "all" &&
        !ex.equipment.includes(selectedEquipment)
      )
        return false;
      if (selectedLevel !== "all" && ex.min_experience !== selectedLevel)
        return false;
      if (
        excludedRestrictions.some((r) =>
          ex.contraindicated_restrictions.includes(r),
        )
      ) {
        return false;
      }
      return true;
    });
  }, [
    selectedEquipment,
    selectedLevel,
    excludedRestrictions,
    EXERCISE_CATALOG,
    query,
  ]);

  const toggleRestrictionFilter = (r: InjuryRestriction) => {
    setExcludedRestrictions((prev) =>
      prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r],
    );
  };

  return (
    <>
      <div className="space-y-6">
        {error ? (
          <p role="alert">
            {error.message}{" "}
            <button onClick={() => void refetch()} className="btn-quiet">
              Retry
            </button>
          </p>
        ) : isPending || dashboardPending ? (
          <div role="status" className="panel p-5">
            Loading exercises…
          </div>
        ) : (
          <CatalogueEditor records={EXERCISE_CATALOG} />
        )}
        <section className="rounded-2xl border border-[#E2E0D8] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E0D8] pb-4">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
                Movement library
              </span>
              <h1 className="mt-1 flex items-center gap-2 text-xl font-bold text-[#14181F]">
                <Filter className="h-4 w-4 text-[#1B4332]" />
                <span>Verified exercises</span>
              </h1>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#525866]">
              Showing {filteredExercises.length} of {EXERCISE_CATALOG.length}{" "}
              verified exercises
            </span>
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="mt-3 rounded-lg border border-[#E2E0D8] px-3 py-2 text-xs"
            aria-label="Search exercises"
            placeholder="Search exercises"
          />
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-[#525866]">
                Equipment:
              </span>
              <button
                type="button"
                onClick={() => setSelectedEquipment("all")}
                className={`rounded-full transition motion-safe:active:scale-[.96] border px-3 py-1 text-xs font-semibold ${
                  selectedEquipment === "all"
                    ? "border-[#14181F] bg-[#14181F] text-white"
                    : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866]"
                }`}
              >
                All Stations
              </button>
              {EQUIPMENT_TYPES.map((eq) => (
                <button
                  key={eq}
                  type="button"
                  onClick={() => setSelectedEquipment(eq)}
                  className={`motion-safe:hover:-translate-y-px rounded-full transition motion-safe:active:scale-[.96] border px-3 py-1 text-xs font-semibold ${
                    selectedEquipment === eq
                      ? "border-[#1B4332] bg-[#1B4332] text-white"
                      : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866] hover:text-[#14181F]"
                  }`}
                >
                  {EQUIPMENT_LABELS[eq]}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#525866]">
                Min Experience:
              </span>
              <select
                aria-label="Filter by minimum experience level"
                value={selectedLevel}
                onChange={(e) =>
                  setSelectedLevel(e.target.value as ExperienceLevel | "all")
                }
                className="rounded-lg border border-[#E2E0D8] bg-[#F7F6F2] px-2.5 py-1 text-xs font-semibold text-[#14181F] outline-none"
              >
                <option value="all">All Levels</option>
                {EXPERIENCE_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              <span className="ml-2 text-xs font-semibold text-[#525866]">
                Exclude Contraindications:
              </span>
              {RESTRICTIONS.map((r) => {
                const active = excludedRestrictions.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleRestrictionFilter(r)}
                    className={`rounded-full transition motion-safe:active:scale-[.96] border px-2.5 py-1 text-[11px] font-semibold ${
                      active
                        ? "border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C]"
                        : "border-[#E2E0D8] bg-white text-[#525866]"
                    }`}
                  >
                    {RESTRICTION_LABELS[r]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E0D8] text-[11px] uppercase tracking-wider text-[#525866]">
                  <th className="py-2.5 pr-4 font-semibold">Exercise</th>
                  <th className="py-2.5 pr-4 font-semibold">Equipment</th>
                  <th className="py-2.5 pr-4 font-semibold">Level</th>
                  <th className="py-2.5 pr-4 font-semibold">
                    Contraindications
                  </th>
                  <th className="py-2.5 pr-4 font-semibold">Prescription</th>
                  <th className="py-2.5 font-semibold">Safe Regression</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E0D8]">
                {filteredExercises.map((ex) => (
                  <tr key={ex.id} className="hover:bg-[#F7F6F2]/60">
                    <td className="py-3 pr-4">
                      <div className="font-bold text-[#14181F]">{ex.name}</div>
                      <div className="text-[11px] text-[#525866]">
                        {ex.movement_pattern} • {ex.primary_muscle}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#E2E0D8] bg-[#F7F6F2] px-2 py-0.5 font-mono text-[11px] text-[#14181F]">
                        <Dumbbell className="h-3 w-3 text-[#1B4332]" />
                        {ex.equipment.join(" + ")}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[#525866]">
                      {ex.min_experience}
                    </td>
                    <td className="py-3 pr-4">
                      {ex.contraindicated_restrictions.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {ex.contraindicated_restrictions.map((r) => (
                            <span
                              key={r}
                              className="rounded bg-[#FEE2E2] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#B91C1C]"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="font-mono text-[10px] text-[#15803D]">
                          No listed exclusions
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-[#14181F]">
                      {ex.default_sets}×{ex.default_reps} @ RPE {ex.default_rpe}
                    </td>
                    <td className="py-3 text-[#525866]">
                      {ex.safe_regression}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

export default workspacePage(AdminExercisesPage, { independent: true });
