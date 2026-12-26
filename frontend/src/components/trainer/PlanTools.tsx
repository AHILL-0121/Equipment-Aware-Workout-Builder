"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { api } from "@/lib/apiClient";
import { exerciseOptions } from "@/lib/adminQueries";
import { getEligibleExercises } from "@/lib/eligibility";
import type { WorkoutPlan } from "@/lib/schemas";

export function PlanTools() {
  const {
    activeTrainee: t,
    equipmentInventory,
    planIds,
    mutate,
  } = useCoachPlan();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const plan = planIds[t.trainee_id];
  const [manualOpen, setManualOpen] = useState(false);
  const catalogue = useQuery({
    ...exerciseOptions,
    enabled: manualOpen && t.restriction_data_confirmed,
  });
  const available = manualOpen
    ? getEligibleExercises(catalogue.data ?? [], equipmentInventory, t)
    : [];

  const pageSize = 10;
  const history = useInfiniteQuery({
    queryKey: ["versions", plan],
    enabled: historyOpen && !!plan,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api<WorkoutPlan[]>(
        "/workouts/" +
          plan +
          "/versions?offset=" +
          pageParam +
          "&limit=" +
          (pageSize + 1),
        "GET",
        undefined,
        true,
        signal,
      ),
    getNextPageParam: (last, _, offset) =>
      last.length > pageSize ? offset + pageSize : undefined,
  });

  async function create(form: React.FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const fields = new FormData(form.currentTarget);
    const days = Array.from({ length: t.days_per_week }, (_, index) => {
      const day_number = index + 1;
      const chosen = fields.getAll("day" + day_number);
      return {
        day_number,
        day_label: "Day " + day_number,
        focus: "Training",
        estimated_minutes: Number(fields.get("minutes" + day_number)),
        exercises: available
          .filter((e) => chosen.includes(e.id))
          .map((e) => ({
            exercise_id: e.id,
            sets: e.default_sets,
            reps: e.default_reps,
            rpe: e.default_rpe,
            rest_seconds: e.default_rest_seconds,
          })),
      };
    });
    if (days.some((d) => !d.exercises.length))
      return setError("Select at least one exercise for every training day.");
    setSaving(true);
    const result = await mutate("/workouts/manual-draft", "POST", {
      trainee_id: t.trainee_id,
      schedule: { days, rationale: fields.get("rationale") },
    });
    setSaving(false);
    setError(result.error ?? "");
  }

  return (
    <div className="space-y-3 text-sm">
      {t.restriction_data_confirmed && (
        <details
          onToggle={(e) => setManualOpen(e.currentTarget.open)}
          className="panel p-4"
        >
          <summary className="cursor-pointer font-semibold text-brand">
            Create manual draft
          </summary>
          {catalogue.isPending ? (
            <p role="status">Loading exercises…</p>
          ) : catalogue.isError ? (
            <button
              className="btn-quiet"
              onClick={() => void catalogue.refetch()}
            >
              Retry loading exercises
            </button>
          ) : available.length === 0 ? (
            <p className="mt-2">
              No verified exercises match this intake and inventory.
            </p>
          ) : (
            <form onSubmit={create} className="mt-3 space-y-3">
              {Array.from({ length: t.days_per_week }, (_, i) => (
                <fieldset key={i} className="space-y-2">
                  <legend className="font-semibold">Day {i + 1}</legend>
                  <label>
                    Minutes{" "}
                    <input
                      className="rounded border border-hairline bg-canvas p-1"
                      name={"minutes" + (i + 1)}
                      type="number"
                      min="1"
                      max="300"
                      defaultValue="30"
                      required
                    />
                  </label>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {available.map((e) => (
                      <label key={e.id}>
                        <input
                          type="checkbox"
                          name={"day" + (i + 1)}
                          value={e.id}
                        />{" "}
                        {e.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <input
                required
                className="field"
                name="rationale"
                placeholder="Trainer rationale"
                maxLength={3000}
              />
              <button
                disabled={saving}
                className="btn"
              >
                Save manual draft for review
              </button>
            </form>
          )}
        </details>
      )}
      {plan && (
        <details
          onToggle={(e) => {
            setHistoryOpen(e.currentTarget.open);
          }}
          className="panel p-4"
        >
          <summary className="cursor-pointer font-semibold text-brand">
            Compare workout versions
          </summary>
          <div className="mt-2 flex gap-3 overflow-x-auto">
            {history.isFetching && <p role="status">Loading history…</p>}
            {history.isError && <p role="alert">{history.error.message}</p>}
            {history.data?.pages
              .flatMap((page) => page.slice(0, pageSize))
              .map((v) => (
                <article
                  className="min-w-64 space-y-2 rounded-md border border-hairline p-3"
                  key={v.version_id}
                >
                  <strong>
                    {v.version} &middot; {v.status} &middot; {v.source}
                  </strong>
                  <p>
                    {v.ai_rationale} {v.revision_reason} {v.pause_reason}
                  </p>
                  {v.days.map((d) => (
                    <div key={d.day_number}>
                      <b>Day {d.day_number}</b>
                      {d.exercises.map((ex) => (
                        <p key={ex.id}>
                          {ex.name} &middot; {ex.sets} × {ex.reps} &middot; RPE{" "}
                          {ex.rpe} &middot; {ex.rest_seconds}s
                        </p>
                      ))}
                    </div>
                  ))}
                </article>
              ))}
            {history.hasNextPage && (
              <button
                className="btn-quiet shrink-0"
                disabled={history.isFetching}
                onClick={() => void history.fetchNextPage()}
              >
                Load older versions
              </button>
            )}
          </div>
        </details>
      )}
      {error && (
        <p role="alert" className="text-status-alert">
          {error}
        </p>
      )}
    </div>
  );
}
