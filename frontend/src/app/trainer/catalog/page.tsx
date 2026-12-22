"use client";
import { workspacePage } from "@/components/layout/AppShell";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { exerciseOptions } from "@/lib/adminQueries";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  Dumbbell,
  Filter,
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
        <section className="flex flex-col gap-3 rounded-2xl border border-[#E2E0D8] bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
              Trainer Reference View • Read-Only Station Status
            </span>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-[#14181F]">
              Equipment Status &amp; Verified Exercise Catalogue
            </h1>
            <p className="mt-0.5 text-xs text-[#525866]">
              Live facility uptime set by Gym Admin. Out-of-service stations are
              automatically excluded during AI draft synthesis.
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            <span className="rounded-lg border border-[#E2E0D8] bg-[#F7F6F2] px-3 py-2 font-semibold text-[#15803D]">
              {equipmentInventory.length - outOfServiceItems.length} Available
            </span>
            <span
              className={`rounded-lg border px-3 py-2 font-semibold ${
                outOfServiceItems.length > 0
                  ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                  : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866]"
              }`}
            >
              {outOfServiceItems.length} Out of Service
            </span>
          </div>
        </section>

        {impactedPlans.length > 0 ? (
          <section className="rounded-2xl border-2 border-[#FCA5A5] bg-[#FEE2E2]/70 p-5">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
              <div className="flex-1 text-xs">
                <div className="font-bold uppercase tracking-wide text-[#B91C1C]">
                  Active Workout Plan Conflict Detected
                </div>
                <ul className="mt-2 space-y-1.5">
                  {impactedPlans.map((imp) => (
                    <li
                      key={imp.traineeId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-2"
                    >
                      <span className="font-semibold text-[#14181F]">
                        {imp.traineeName} ({imp.traineeId}):{" "}
                        <span className="font-normal text-[#525866]">
                          Uses{" "}
                          {imp.equipment
                            .map((e) => EQUIPMENT_LABELS[e])
                            .join(", ")}{" "}
                          ({imp.exercises.join(", ")})
                        </span>
                      </span>
                      <Link
                        href="/trainer/builder"
                        className="font-semibold text-[#B91C1C] underline"
                      >
                        Substitute in Builder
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
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[#525866]">
            Floor Station Uptime
          </h2>
          <StaggerList className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {equipmentInventory.map((item) => {
              const isAvailable = item.status === "Available";
              return (
                <StaggerItem key={item.type}>
                  <HoverLiftCard
                    className={`h-full rounded-2xl border p-4 ${
                      isAvailable
                        ? "border-[#E2E0D8] bg-white"
                        : "border-[#FCA5A5] bg-[#FEE2E2]/45"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded bg-[#F7F6F2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#525866]">
                        {item.type}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isAvailable
                            ? "bg-[#DCFCE7] text-[#15803D]"
                            : "bg-[#FEE2E2] text-[#B91C1C]"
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
                    <h3 className="mt-2.5 text-sm font-bold text-[#14181F]">
                      {item.label}
                    </h3>
                    <div className="mt-1 text-[11px] text-[#525866]">
                      {item.zone} •{" "}
                      <span className="font-mono tabular-nums">
                        {item.units_operational}/{item.units_total} units
                      </span>
                    </div>
                  </HoverLiftCard>
                </StaggerItem>
              );
            })}
          </StaggerList>
        </section>

        {/* Filterable Verified Exercise Catalogue */}
        <section className="rounded-2xl border border-[#E2E0D8] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E0D8] pb-4">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-[#1B4332]" />
              <h2 className="text-base font-bold text-[#14181F]">
                Verified Exercise Catalogue
              </h2>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#525866]">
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
            className="mt-3 rounded-lg border border-[#E2E0D8] px-3 py-2 text-xs"
            aria-label="Search exercises"
            placeholder="Search exercises"
          />
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-[#525866]">
                Equipment:
              </span>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setSelectedEquipment("all")}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  selectedEquipment === "all"
                    ? "border-[#14181F] bg-[#14181F] text-white"
                    : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866]"
                }`}
              >
                All Stations
              </motion.button>
              {EQUIPMENT_TYPES.map((eq) => (
                <motion.button
                  key={eq}
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setSelectedEquipment(eq)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    selectedEquipment === eq
                      ? "border-[#1B4332] bg-[#1B4332] text-white"
                      : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866] hover:text-[#14181F]"
                  }`}
                >
                  {EQUIPMENT_LABELS[eq]}
                </motion.button>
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
                  <motion.button
                    key={r}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => toggleRestrictionFilter(r)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      active
                        ? "border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C]"
                        : "border-[#E2E0D8] bg-white text-[#525866]"
                    }`}
                  >
                    {RESTRICTION_LABELS[r]}
                  </motion.button>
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
                  <th className="py-2.5 font-semibold">Prescription</th>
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
                    <td className="py-3 font-mono tabular-nums text-[#14181F]">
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
