"use client";
import { workspacePage } from "@/components/layout/AppShell";
import { Suspense, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  UserPlus,
  Users,
  Pencil,
  Trash2,
  Power,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { PersonaAvatar } from "@/components/PersonaAvatar";
import { getProfileImage } from "@/lib/media";
import {
  rosterOptions,
  type AccountRow,
  type Choices,
} from "@/lib/adminQueries";
const AccountModal = dynamic(
  () =>
    import("@/components/admin/AdminCreateAccountModal").then(
      (m) => m.AdminCreateAccountModal,
    ),
  {
    loading: () => (
      <p role="status" className="panel p-6">
        Opening account form…
      </p>
    ),
  },
);
const id = (u: AccountRow) => (u.role === "trainer" ? u.id : u.trainee_id);
type Action = (
  | { type: "edit" | "delete" | "deactivate" | "activate"; user: AccountRow }
  | { type: "create"; user?: undefined }
) & { choices: Choices };

function People() {
  const params = useSearchParams();
  const {
    mutate,
    deleteTrainerAccount,
    deleteTraineeAccount,
    assignTraineeToTrainer,
  } = useCoachPlan();
  const [filter, setFilter] = useState({
    q: "",
    role: ["trainer", "trainee"].includes(params.get("role") ?? "")
      ? params.get("role")!
      : "",
    status: ["active", "inactive"].includes(params.get("status") ?? "")
      ? params.get("status")!
      : "",
    page: 1,
  });
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(filter.q.trim()), 220);
    return () => clearTimeout(timer);
  }, [filter.q]);
  const update = (field: string, value: string) =>
    setFilter((old) => ({ ...old, [field]: value, page: 1 }));
  const accounts = useQuery(
    rosterOptions(query, filter.role, filter.status, filter.page),
  );
  const [action, setAction] = useState<Action>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (action) dialog.current?.showModal();
    else dialog.current?.close();
  }, [action]);
  const close = () => {
    setAction(undefined);
    setError("");
  };
  const data = accounts.data;
  const choices = data?.choices;
  const coaches = action?.choices.coaches ?? choices?.coaches ?? [];
  const target = action?.user;
  const transfer =
    target?.role === "trainer" &&
    !!target.assignedCount &&
    action?.type !== "activate";
  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target || busy) return;
    const to =
      String(new FormData(e.currentTarget).get("coach") || "") || undefined;
    setBusy(true);
    const result =
      action?.type === "delete"
        ? target.role === "trainer"
          ? await deleteTrainerAccount(target.id, to)
          : await deleteTraineeAccount(target.trainee_id)
        : await mutate("/admin/users/" + id(target), "PATCH", {
            is_active: action?.type === "activate",
            reassign_to: to,
          });
    setBusy(false);
    if (result.ok) close();
    else setError(result.error ?? "Unable to update account");
  }
  const failure = accounts.error;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Account management</p>
          <h1 className="page-title">People</h1>
          <p className="mt-1.5 text-sm text-secondary-text">
            Manage sign-in access and trainer assignments.
          </p>
        </div>
        <button
          className="btn"
          disabled={!choices}
          onClick={() => choices && setAction({ type: "create", choices })}
        >
          <UserPlus size={17} />
          Create account
        </button>
      </div>
      <div className="panel overflow-hidden">
        <div className="grid grid-cols-2 gap-3 p-4 sm:flex sm:flex-wrap">
          <label className="relative col-span-2 min-w-0 flex-1">
            <Search
              className="absolute left-3 top-3.5 text-secondary-text"
              size={17}
            />
            <input
              className="field !pl-10"
              type="search"
              placeholder="Name, username, ID or email"
              aria-label="Search accounts"
              title="Search by name, username, ID or email"
              maxLength={160}
              value={filter.q}
              onChange={(e) => update("q", e.target.value)}
            />
          </label>
          <select
            className="field sm:!w-36"
            value={filter.role}
            aria-label="Role"
            onChange={(e) => update("role", e.target.value)}
          >
            <option value="">All roles</option>
            <option value="trainer">Trainers</option>
            <option value="trainee">Trainees</option>
          </select>
          <select
            className="field sm:!w-36"
            value={filter.status}
            aria-label="Status"
            onChange={(e) => update("status", e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        {failure ? (
          <div role="alert" className="p-6">
            {failure.message}{" "}
            <button
              className="btn-quiet"
              onClick={() => {
                void accounts.refetch();
              }}
            >
              Retry
            </button>
          </div>
        ) : !data || !choices ? (
          <div role="status" className="space-y-4 p-6">
            Loading accounts…
            <div className="mt-4 h-24 animate-pulse rounded-md bg-canvas" />
          </div>
        ) : !data.items.length ? (
          <div className="grid justify-items-center gap-3 border-t border-hairline px-5 py-16 text-center">
            <Users className="text-brand" />
            <h2 className="font-bold">
              {filter.q || filter.role || filter.status
                ? "No matching accounts"
                : "Your roster is empty"}
            </h2>
            <p className="text-sm text-secondary-text">
              {filter.q || filter.role || filter.status
                ? "Try another name or filter."
                : "Create a trainer or trainee account to get started."}
            </p>
          </div>
        ) : (
          <table
            className="roster w-full text-left text-sm"
            aria-label="Trainers and trainees"
          >
            <thead className="bg-canvas text-xs text-secondary-text">
              <tr>
                {[
                  "Person",
                  "Username",
                  "Role",
                  "Status",
                  "Assignment",
                  "Actions",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => (
                <tr
                  key={id(u)}
                  className="border-t border-hairline hover:bg-surface-muted/40"
                >
                  <td>
                    <div className="flex items-center gap-3">
                      <PersonaAvatar
                        src={getProfileImage(u.role, u.gender)}
                        alt=""
                        initials={u.initials}
                        size="md"
                      />
                      <div>
                        <strong>{u.name}</strong>
                        <div className="mt-1 text-xs text-secondary-text">
                          Profile {id(u)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td data-label="Username">
                    <span className="select-all font-semibold">
                      {u.username}
                    </span>
                    <div className="select-all text-xs text-brand">User ID {u.user_code}</div>
                    <div className="text-xs text-secondary-text">{u.email}</div>
                  </td>
                  <td data-label="Role">
                    <span className="text-sm capitalize">
                      {u.role}
                    </span>
                  </td>
                  <td data-label="Status">
                    <span
                      className={
                        u.is_active
                          ? "font-bold text-status-active"
                          : "font-bold text-status-alert"
                      }
                    >
                      {u.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td data-label="Assignment">
                    {u.role === "trainer" ? (
                      <span>{u.assignedCount} assigned</span>
                    ) : (
                      <select
                        id={"assign-" + id(u)}
                        aria-label={"Trainer for " + u.name}
                        disabled={!u.is_active || busy}
                        className="w-52 max-w-full rounded-md border border-hairline bg-surface px-2 py-2 disabled:opacity-60"
                        value={u.assigned_trainer_id ?? ""}
                        onChange={async (e) => {
                          setBusy(true);
                          await assignTraineeToTrainer(
                            u.trainee_id,
                            e.target.value,
                          );
                          setBusy(false);
                        }}
                      >
                        <option disabled value="">
                          Unassigned
                        </option>
                        {coaches.map((c) => (
                          <option value={c.id} key={c.id}>
                            {c.name} ({c.id})
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td data-label="Actions">
                    <div className="flex items-center gap-1">
                      <button
                        title="Edit / reset password"
                        aria-label={"Edit / reset password for " + u.name}
                        className="icon-btn"
                        onClick={() =>
                          setAction({ type: "edit", user: u, choices })
                        }
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        className="icon-btn"
                        title={u.is_active ? "Deactivate" : "Activate"}
                        aria-label={
                          (u.is_active ? "Deactivate " : "Activate ") + u.name
                        }
                        onClick={() =>
                          setAction({
                            type: u.is_active ? "deactivate" : "activate",
                            user: u,
                            choices,
                          })
                        }
                      >
                        <Power size={16} />
                      </button>
                      <button
                        className="icon-btn !text-status-alert"
                        title="Delete account"
                        aria-label={"Delete " + u.name}
                        onClick={() =>
                          setAction({ type: "delete", user: u, choices })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-hairline px-5 py-3 text-xs font-medium">
            <span>
              {data.total} accounts · Page {data.page} of{" "}
              {Math.ceil(data.total / data.size)}
            </span>
            <div className="flex gap-2">
              {[-1, 1].map((step) => (
                <button
                  key={step}
                  className="icon-btn"
                  disabled={
                    step < 0
                      ? data.page === 1
                      : data.page * data.size >= data.total
                  }
                  aria-label={step < 0 ? "Previous page" : "Next page"}
                  onClick={() =>
                    setFilter({ ...filter, page: data.page + step })
                  }
                >
                  {step < 0 ? (
                    <ChevronLeft size={16} />
                  ) : (
                    <ChevronRight size={16} />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <dialog
        className="m-auto overflow-visible rounded-md backdrop:bg-black/45"
        ref={dialog}
        aria-label="Account management"
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else close();
        }}
      >
        {action?.type === "create" || action?.type === "edit" ? (
          <AccountModal
            choices={action.choices}
            open
            account={target}
            onClose={close}
          />
        ) : target && action ? (
          <form
            className="w-[min(420px,90vw)] space-y-4 rounded-md bg-surface p-6"
            onSubmit={confirm}
          >
            <button
              type="button"
              className="float-right"
              aria-label="Cancel"
              onClick={close}
            >
              <X size={18} />
            </button>
            <h2 className="text-lg font-bold">
              <span className="capitalize">{action.type}</span> {target.name}?
            </h2>
            <p className="text-sm text-secondary-text">
              {action.type === "delete"
                ? "This archives the account and ends login access. Its workout history stays intact."
                : action.type === "activate"
                  ? "This restores sign-in access with the current credentials."
                  : "This signs the user out and blocks access until reactivation."}
            </p>
            {transfer && (
              <label className="block text-sm">
                Reassign {target.assignedCount} trainees
                <select
                  required
                  name="coach"
                  className="field mt-2"
                  defaultValue=""
                >
                  <option value="" disabled>
                    Choose an active replacement
                  </option>
                  {coaches
                    .filter((c) => c.id !== id(target))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
                {!coaches.some((c) => c.id !== id(target)) &&
                  "Create another trainer first."}
              </label>
            )}
            {error && (
              <p role="alert" className="text-sm text-status-alert">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-quiet" onClick={close}>
                Cancel
              </button>
              <button
                className={
                  "btn " + (action.type === "delete" ? "!bg-status-alert" : "")
                }
                disabled={busy}
              >
                Confirm {action.type}
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}
function UsersPage() {
  return (
    <Suspense fallback={<p role="status">Loading accounts…</p>}>
      <People />
    </Suspense>
  );
}

export default workspacePage(UsersPage, { independent: true });
