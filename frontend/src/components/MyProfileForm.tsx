"use client";

import { useRef } from "react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import {
  GOALS,
  EXPERIENCE_LEVELS,
  RESTRICTIONS,
  EQUIPMENT_TYPES,
  EQUIPMENT_LABELS,
  RESTRICTION_LABELS,
} from "@/lib/schemas";

const field = "rounded-lg border border-[#E2E0D8] p-2";
const button = "rounded-lg bg-[#1B4332] px-3 py-2 text-white font-semibold";
export function PasswordForm() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { mutate, role } = useCoachPlan();
  const minimum = role === "admin" ? 12 : 10;
  return (
    <>
      <button
        className={field + " min-h-10 text-xs font-semibold"}
        onClick={() => dialog.current?.showModal()}
      >
        Change password
      </button>
      <dialog
        ref={dialog}
        className="m-auto rounded-2xl p-6 backdrop:bg-black/40"
        onClose={(e) => e.currentTarget.querySelector("form")?.reset()}
      >
        <form
          className="grid gap-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const result = await mutate(
              "/auth/change-password",
              "POST",
              Object.fromEntries(new FormData(form)),
            );
            if (result.ok) dialog.current?.close();
            else
              form.querySelector("output")!.textContent =
                result.error ?? "Could not change password";
          }}
        >
          <strong>Change password</strong>
          <input
            className={field}
            type="password"
            required
            autoComplete="current-password"
            name="current_password"
            aria-label="Current password"
            placeholder="Current password"
          />
          <input
            className={field}
            type="password"
            required
            minLength={minimum}
            maxLength={256}
            autoComplete="new-password"
            name="new_password"
            aria-label="New password"
            placeholder={"New password (" + minimum + "+ characters)"}
          />
          <output role="alert" className="text-red-800" />
          <button className={button}>Save password</button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </form>
      </dialog>
    </>
  );
}

export function MyProfileForm() {
  const { activeTrainee: t, mutate } = useCoachPlan();
  return (
    <details className="rounded-xl border border-[#E2E0D8] bg-white p-4 text-xs">
      <summary className="cursor-pointer font-semibold text-[#1B4332]">
        Edit training profile
      </summary>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          await mutate("/trainee/profile", "PATCH", {
            experience_level: data.get("level"),
            goals: data.get("goal"),
            days_per_week: Number(data.get("days")),
            restrictions: data.getAll("restriction"),
            available_equipment: data.getAll("equipment"),
            restriction_data_confirmed: data.has("confirmed"),
          });
        }}
      >
        <label>
          Experience{" "}
          <select
            className={field}
            name="level"
            defaultValue={t.experience_level}
          >
            {EXPERIENCE_LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          Goal{" "}
          <select className={field} name="goal" defaultValue={t.goals}>
            {GOALS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label>
          Days per week{" "}
          <input
            className={field}
            name="days"
            defaultValue={t.days_per_week}
            required
            type="number"
            min="1"
            max="7"
          />
        </label>
        <fieldset>
          <legend>Restrictions</legend>
          {RESTRICTIONS.map((r) => (
            <label className="block" key={r}>
              <input
                type="checkbox"
                name="restriction"
                value={r}
                defaultChecked={t.restrictions.includes(r)}
              />{" "}
              {RESTRICTION_LABELS[r]}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Equipment</legend>
          {EQUIPMENT_TYPES.map((g) => (
            <label className="block" key={g}>
              <input
                type="checkbox"
                name="equipment"
                value={g}
                defaultChecked={t.available_equipment.includes(g)}
              />{" "}
              {EQUIPMENT_LABELS[g]}
            </label>
          ))}
        </fieldset>
        <div className="space-y-3">
          <label>
            <input
              type="checkbox"
              name="confirmed"
              defaultChecked={t.restriction_data_confirmed}
            />{" "}
            I confirm my restriction information
          </label>
          <p>Changes pause your current plan until your trainer reviews it.</p>
          <button className={button}>Save profile</button>
        </div>
      </form>
    </details>
  );
}
