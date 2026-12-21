"use client";

import { useState } from "react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import {
  EQUIPMENT_TYPES,
  EQUIPMENT_LABELS,
  EXPERIENCE_LEVELS,
  RESTRICTIONS,
} from "@/lib/schemas";

const field = "rounded-lg border border-[#E2E0D8] bg-white p-2";
const button = "rounded-lg bg-[#1B4332] px-3 py-2 font-semibold text-white";

export function CatalogueEditor({
  inventory = false,
  records:exercises=[],
}: {
  inventory?: boolean;
  records?:import("@/lib/schemas").ExerciseCatalogItem[];
}) {
  const { mutate, equipmentInventory } = useCoachPlan();
  const [selected, select] = useState("");
  const [pending, setPending] = useState(false);
  const exercise = exercises.find((e) => e.id === selected);
  const station = equipmentInventory.find((e) => e.id === selected);
  const record = inventory ? station : exercise;
  const target = inventory ? "/equipment" : "/exercises";
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = inventory
      ? {
          ...(!record && { name: form.get("name") }),
          category: form.get("category"),
          zone: form.get("zone"),
          units_total: Number(form.get("units_total")),
          units_operational: Number(form.get("units_operational")),
          maintenance_note: form.get("maintenance_note"),
        }
      : {
          code: form.get("code"),
          name: form.get("name"),
          muscle_group: form.get("muscle_group"),
          experience_level: form.get("experience_level"),
          equipment: form.getAll("equipment"),
          contraindications: form.getAll("contraindications"),
          source_note: form.get("source_note"),
          is_verified: true,
          coaching_cue: form.get("coaching_cue"),
          movement_pattern: form.get("movement_pattern"),
        };
    setPending(true);
    const result = await mutate(
      target + (record ? "/" + record.id : ""),
      record ? "PATCH" : "POST",
      body,
    );
    if (result.ok) select("");
    setPending(false);
  }
  return (
    <details className="rounded-xl border border-[#E2E0D8] bg-white p-4 text-xs">
      <summary className="cursor-pointer font-semibold text-[#1B4332]">
        {inventory
          ? "Register or edit equipment"
          : "Add or edit a verified exercise"}
      </summary>
      <select
        aria-label="Select record"
        className={field + " my-3"}
        value={selected}
        onChange={(e) => select(e.target.value)}
      >
        <option value="">New entry</option>
        {inventory
          ? equipmentInventory.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))
          : exercises.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
      </select>
      <form
        key={selected}
        onSubmit={save}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {inventory ? (
          <>
            {!station && (
              <select
                name="name"
                required
                className={field}
                aria-label="Equipment"
              >
                {EQUIPMENT_TYPES.filter(
                  (g) => !equipmentInventory.some((r) => r.type === g),
                ).map((g) => (
                  <option key={g} value={g}>
                    {EQUIPMENT_LABELS[g]}
                  </option>
                ))}
              </select>
            )}
            <input
              name="category"
              required
              className={field}
              placeholder="Category"
              defaultValue={station?.category}
            />
            <input
              name="zone"
              required
              className={field}
              placeholder="Zone"
              defaultValue={station?.zone}
            />
            <label>
              Total units{" "}
              <input
                className={field}
                name="units_total"
                type="number"
                min="1"
                required
                defaultValue={station?.units_total ?? 1}
              />
            </label>
            <label>
              Operational{" "}
              <input
                className={field}
                name="units_operational"
                type="number"
                min="0"
                required
                defaultValue={station?.units_operational ?? 1}
              />
            </label>
            <input
              className={field}
              name="maintenance_note"
              placeholder="Maintenance note"
              defaultValue={station?.maintenance_note}
            />
          </>
        ) : (
          <>
            <input
              className={field}
              name="code"
              required
              readOnly={!!exercise}
              placeholder="Exercise ID"
              defaultValue={exercise?.id}
            />
            <input
              className={field}
              name="name"
              required
              placeholder="Exercise name"
              defaultValue={exercise?.name}
            />
            <input
              className={field}
              name="muscle_group"
              required
              placeholder="Muscle group"
              defaultValue={exercise?.primary_muscle}
            />
            <input
              className={field}
              name="movement_pattern"
              required
              placeholder="Movement pattern"
              defaultValue={exercise?.movement_pattern}
            />
            <input
              className={field}
              name="coaching_cue"
              placeholder="Coaching cue"
              defaultValue={exercise?.coaching_cue}
            />
            <select
              className={field}
              name="experience_level"
              aria-label="Minimum experience"
              defaultValue={exercise?.min_experience}
            >
              {EXPERIENCE_LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <fieldset>
              <legend>Required equipment</legend>
              {equipmentInventory.map((g) => (
                <label key={g.id} className="block">
                  <input
                    name="equipment"
                    type="checkbox"
                    value={g.type}
                    defaultChecked={exercise?.equipment.includes(g.type)}
                  />{" "}
                  {g.label}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Contraindications</legend>
              {RESTRICTIONS.map((r) => (
                <label className="block" key={r}>
                  <input
                    name="contraindications"
                    type="checkbox"
                    value={r}
                    defaultChecked={exercise?.contraindicated_restrictions.includes(
                      r,
                    )}
                  />{" "}
                  {r}
                </label>
              ))}
            </fieldset>
            <div className="space-y-3">
              <input
                className={field}
                name="source_note"
                required
                placeholder="Verification source"
                defaultValue={exercise?.source_note}
              />
              <label className="block">
                <input type="checkbox" required /> Metadata verified. Changes
                pause affected plans.
              </label>
            </div>
          </>
        )}
        <button className={button} disabled={pending}>
          Save changes
        </button>
        {exercise && (
          <button
            type="button"
            className="text-red-800"
            onClick={async () => {
              if (
                confirm("Withdraw this exercise and pause affected plans?") &&
                (await mutate(target + "/" + exercise.id, "DELETE")).ok
              )
                select("");
            }}
          >
            Withdraw exercise
          </button>
        )}
      </form>
    </details>
  );
}
