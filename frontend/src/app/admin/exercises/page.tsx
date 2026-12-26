"use client";
import { workspacePage } from "@/components/layout/AppShell";

import { useQuery } from "@tanstack/react-query";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { exerciseOptions } from "@/lib/adminQueries";
import { CatalogueEditor } from "@/components/admin/CatalogueEditor";
import { useMemo, useState } from "react";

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
        <section className="panel p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
            <div>
              <span className="eyebrow">
                Movement library
              </span>
              <h1 className="page-title mt-1">
                <span>Verified exercises</span>
              </h1>
            </div>
            <span className="text-sm tabular-nums text-secondary-text">
              Showing {filteredExercises.length} of {EXERCISE_CATALOG.length}{" "}
              verified exercises
            </span>
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="field mt-4 sm:max-w-sm"
            aria-label="Search exercises"
            placeholder="Search exercises"
          />
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 w-full text-[13px] font-semibold text-secondary-text sm:w-auto">
                Equipment
              </span>
              <button
                type="button"
                onClick={() => setSelectedEquipment("all")}
                className={`filter-option ${
                  selectedEquipment === "all"
                    ? "border-brand bg-brand text-white"
                    : "border-hairline bg-surface text-secondary-text hover:border-brand-hover hover:text-ink"
                }`}
              >
                All stations
              </button>
              {EQUIPMENT_TYPES.map((eq) => (
                <button
                  key={eq}
                  type="button"
                  onClick={() => setSelectedEquipment(eq)}
                  className={`filter-option ${
                    selectedEquipment === eq
                      ? "border-brand bg-brand text-white"
                      : "border-hairline bg-surface text-secondary-text hover:border-brand-hover hover:text-ink"
                  }`}
                >
                  {EQUIPMENT_LABELS[eq]}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold text-secondary-text">
                Minimum experience
              </span>
              <select
                aria-label="Filter by minimum experience level"
                value={selectedLevel}
                onChange={(e) =>
                  setSelectedLevel(e.target.value as ExperienceLevel | "all")
                }
                className="min-h-9 rounded border border-hairline bg-canvas px-2.5 py-1 text-[13px] font-medium text-ink"
              >
                <option value="all">All levels</option>
                {EXPERIENCE_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              <span className="w-full text-[13px] font-semibold text-secondary-text xl:ml-2 xl:w-auto">
                Exclude contraindications
              </span>
              {RESTRICTIONS.map((r) => {
                const active = excludedRestrictions.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleRestrictionFilter(r)}
                    className={`filter-option ${
                      active
                        ? "border-status-alert bg-alert-soft text-status-alert"
                        : "border-hairline bg-surface text-secondary-text hover:border-brand-hover hover:text-ink"
                    }`}
                  >
                    {RESTRICTION_LABELS[r]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="exercise-table w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hairline text-[13px] text-secondary-text">
                  <th className="py-2.5 pr-4 font-semibold">Exercise</th>
                  <th className="py-2.5 pr-4 font-semibold">Equipment</th>
                  <th className="py-2.5 pr-4 font-semibold">Level</th>
                  <th className="py-2.5 pr-4 font-semibold">
                    Contraindications
                  </th>
                  <th className="py-2.5 pr-4 font-semibold">Prescription</th>
                  <th className="py-2.5 font-semibold">Safe regression</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {filteredExercises.map((ex) => (
                  <tr key={ex.id} className="hover:bg-canvas/60">
                    <td className="py-3 pr-4">
                      <div className="font-bold text-ink">{ex.name}</div>
                      <div className="text-xs text-secondary-text">
                        {ex.movement_pattern} • {ex.primary_muscle}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="text-[13px] text-ink">
                        {ex.equipment.map((key) => EQUIPMENT_LABELS[key] ?? key).join(" + ")}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-[13px] text-secondary-text">
                      {ex.min_experience}
                    </td>
                    <td className="py-3 pr-4">
                      {ex.contraindicated_restrictions.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {ex.contraindicated_restrictions.map((r) => (
                            <span
                              key={r}
                              className="rounded bg-alert-soft px-1.5 py-0.5 text-xs font-semibold text-status-alert"
                            >
                              {RESTRICTION_LABELS[r] ?? r}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[13px] text-secondary-text">
                          No listed exclusions
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-ink">
                      {ex.default_sets}×{ex.default_reps} @ RPE {ex.default_rpe}
                    </td>
                    <td className="py-3 text-secondary-text">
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
