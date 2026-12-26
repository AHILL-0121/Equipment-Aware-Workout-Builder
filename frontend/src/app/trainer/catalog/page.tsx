"use client";
import { workspacePage } from "@/components/layout/AppShell";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { exerciseOptions } from "@/lib/adminQueries";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";

import {
  HoverLiftCard,
  StaggerItem,
  StaggerList,
} from "@/components/motion/MotionPrimitives";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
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

function TrainerCatalogPage() {
  const { equipmentInventory, activePlans, trainees } = useCoachPlan();
  const catalogue = useQuery(exerciseOptions);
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

  const outOfServiceItems = useMemo(
    () => equipmentInventory.filter((item) => item.status === "Out of Service"),
    [equipmentInventory],
  );

  const impactedPlans = useMemo(() => {
    const outSet = new Set(outOfServiceItems.map((i) => i.type));
    if (outSet.size === 0) return [];

    const impacts: {
      traineeId: string;
      traineeName: string;
      equipment: EquipmentType[];
      exercises: string[];
    }[] = [];

    for (const trainee of trainees) {
      const plan = activePlans[trainee.trainee_id];
      if (!plan) continue;
      const hitEquipment = new Set<EquipmentType>();
      const hitExercises = new Set<string>();
      for (const day of plan.days) {
        for (const ex of day.exercises) {
          for (const key of ex.equipment_types.filter((k) => outSet.has(k))) {
            hitEquipment.add(key);
            hitExercises.add(ex.name);
          }
        }
      }
      if (hitEquipment.size > 0) {
        impacts.push({
          traineeId: trainee.trainee_id,
          traineeName: trainee.name,
          equipment: Array.from(hitEquipment),
          exercises: Array.from(hitExercises),
        });
      }
    }
    return impacts;
  }, [outOfServiceItems, activePlans, trainees]);

  const filteredExercises = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (catalogue.data ?? []).filter((ex) => {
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
    catalogue.data,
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
        <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="eyebrow">
              Trainer reference · Read only
            </span>
            <h1 className="mt-1 page-title">
              Gym equipment and exercises
            </h1>
            <p className="mt-1.5 text-sm text-secondary-text">
              The gym admin updates availability. AI drafts exclude stations that are out of service.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 text-sm tabular-nums">
            <span className="font-semibold text-status-active">
              {equipmentInventory.length - outOfServiceItems.length} available
            </span>
            <span
              className={`border-l border-hairline pl-3 font-semibold ${
                outOfServiceItems.length > 0
                  ? "text-status-alert"
                  : "text-secondary-text"
              }`}
            >
              {outOfServiceItems.length} out of service
            </span>
          </div>
        </section>

        {impactedPlans.length > 0 ? (
          <section className="rounded-md border-2 border-status-alert/35 bg-alert-soft/70 p-5">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-alert" />
              <div className="flex-1 text-xs">
                <div className="font-bold text-status-alert">
                  Equipment unavailable for active plans
                </div>
                <ul className="mt-2 space-y-1.5">
                  {impactedPlans.map((imp) => (
                    <li
                      key={imp.traineeId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white/80 px-3 py-2"
                    >
                      <span className="font-semibold text-ink">
                        {imp.traineeName} ({imp.traineeId}):{" "}
                        <span className="font-normal text-secondary-text">
                          Uses{" "}
                          {imp.equipment
                            .map((e) => EQUIPMENT_LABELS[e])
                            .join(", ")}{" "}
                          ({imp.exercises.join(", ")})
                        </span>
                      </span>
                      <Link
                        href="/trainer/builder"
                        className="font-semibold text-status-alert underline"
                      >
                        Substitute in builder
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ) : null}

        {/* Read-Only Station Status */}
        <section>
          <h2 className="mb-3 font-semibold text-ink">
            Station availability
          </h2>
          <StaggerList className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {equipmentInventory.map((item) => {
              const isAvailable = item.status === "Available";
              return (
                <StaggerItem key={item.type}>
                  <HoverLiftCard
                    className={`h-full rounded-md border p-4 ${
                      isAvailable
                        ? "border-hairline bg-surface"
                        : "border-status-alert/35 bg-alert-soft/45"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="text-xs text-secondary-text">
                        {item.type}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          isAvailable
                            ? "text-status-active"
                            : "text-status-alert"
                        }`}
                      >
                        {isAvailable ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {item.status}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-ink">
                      {item.label}
                    </h3>
                    <div className="mt-1 text-xs text-secondary-text">
                      {item.zone} •{" "}
                      <span className="tabular-nums">
                        {item.units_operational}/{item.units_total} units
                      </span>
                    </div>
                  </HoverLiftCard>
                </StaggerItem>
              );
            })}
          </StaggerList>
        </section>

        {/* Filterable Verified exercises */}
        <section className="panel p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-ink">
                Verified exercises
              </h2>
            </div>
            <span className="text-sm tabular-nums text-secondary-text">
              {catalogue.isPending ? (
                <span role="status">Loading exercises…</span>
              ) : catalogue.isError ? (
                <button className="btn-quiet" onClick={() => void catalogue.refetch()}>
                  Retry loading exercises
                </button>
              ) : (
                <>Showing {filteredExercises.length} of {catalogue.data.length} exercises</>
              )}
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
                  <th className="py-2.5 font-semibold">Prescription</th>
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
                    <td className="py-3 tabular-nums text-ink">
                      {ex.default_sets}×{ex.default_reps} @ RPE {ex.default_rpe}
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

export default workspacePage(TrainerCatalogPage);
