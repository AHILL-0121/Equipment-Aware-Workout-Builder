"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, ApiError } from "@/lib/apiClient";
import type {
  AdminCreateTraineeValues,
  AdminCreateTrainerValues,
  AuditLogEntry,
  EquipmentInventoryItem,
  EquipmentType,
  Gender,
  LoginFormValues,
  PlannedExercise,
  SessionFeedbackPayload,
  SessionLogEntry,
  TraineeConstraintPayload,
  TraineeProfile,
  TrainerProfile,
  UserRole,
  WeeklyAdherencePoint,
  WorkoutDay,
  WorkoutPlan,
} from "@/lib/schemas";

interface User {
  userId: string;
  user_code: string;
  must_change_password: boolean;
  userName: string;
  role: UserRole;
  username: string;
  email: string | null;
}
interface Dashboard {
  adherence_pct: number | null;
  pending_feedback: number;
  accountCounts?: {
    trainers: number;
    trainees: number;
    active: number;
    inactive: number;
  };
  conflicts?: { name: string; id: string; exercises: string[] }[];
  trainers: TrainerProfile[];
  trainees: TraineeProfile[];
  activePlans: Record<string, WorkoutPlan>;
  draftPlans: Record<string, WorkoutPlan>;
  planIds: Record<string, string>;
  equipmentInventory: EquipmentInventoryItem[];
  sessionLogs: SessionLogEntry[];
  weeklyAdherence: WeeklyAdherencePoint[];
  auditLogs: AuditLogEntry[];
  todayDay: WorkoutDay | null;
  week: { date: string; day: number | null; label: string | null }[];
  today: string;
  pauseReason: string | null;
}
const empty: Dashboard = {
  adherence_pct: null,
  pending_feedback: 0,
  trainers: [],
  trainees: [],
  activePlans: {},
  draftPlans: {},
  planIds: {},
  equipmentInventory: [],
  sessionLogs: [],
  weeklyAdherence: [],
  auditLogs: [],
  week: [],
  today: "",
  todayDay: null,
  pauseReason: null,
};

function message(e: unknown) {
  return e instanceof Error ? e.message : "Request failed";
}

function useWorkspace() {
  const client = useQueryClient();
  const [noticeError, setNoticeError] = useState(false);
  const [lastSyncNotice, notice] = useState<string | null>(null);
  const [selected, setActiveTraineeId] = useState("");
  const [dirty, setDirty] = useState<Record<string, WorkoutPlan>>({});
  const session = useQuery({
    queryKey: ["session"],
    staleTime: Infinity,
    retry: false,
    queryFn: () => api<User | null>("/auth/session", "POST", undefined, false),
  });
  const currentUser = session.data ?? null;
  const destination = !currentUser
    ? "/login"
    : currentUser.must_change_password
      ? "/change-password"
      : "/" + currentUser.role;
  const scope = [currentUser?.role, currentUser?.userId];
  const dashboard = useQuery({
    queryKey: ["dashboard", ...scope],
    enabled: !!currentUser && !currentUser.must_change_password,
    queryFn: async ({ signal }) => {
      const path =
        "/" +
        currentUser!.role +
        "/dashboard" +
        (currentUser!.role === "admin"
          ? "?summary=true"
          : currentUser!.role === "trainer"
            ? "?include_catalogue=false&compact=true"
            : "");
      return {
        ...empty,
        ...(await api<Dashboard>(path, "GET", undefined, true, signal)),
      };
    },
    refetchInterval: 60000,
  });
  const data = dashboard.data ?? empty;
  const authReady = !session.isPending;
  const reset = useCallback(() => {
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" });
    client.setQueryData(["session"], null);
    setActiveTraineeId("");
    setDirty({});
    notice(null);
    setNoticeError(false);
  }, [client]);
  const failure = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && [401, 403].includes(e.status)) reset();
      setNoticeError(true);
      notice(message(e));
      return { ok: false, error: message(e) };
    },
    [reset],
  );
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (
          event.type === "updated" &&
          event.action.type === "error" &&
          event.query.queryKey[0] !== "session"
        )
          failure(event.action.error);
      }),
    [client, failure],
  );
  async function loginAs(values: LoginFormValues) {
    const path = "/auth/login?include_overview=true";
    const { overview, ...user } = await api<User & { overview?: Partial<Dashboard> }>(
      path, "POST", values, false,
    );
    reset();
    if (!user.must_change_password && user.role === "admin" && overview)
      client.setQueryData(["dashboard", user.role, user.userId], {
        ...empty,
        ...overview,
      });
    client.setQueryData(["session"], user);
  }
  async function finishPasswordChange(fields: FormData) {
    try {
      const user = await api<User>(
        "/auth/change-password",
        "POST",
        Object.fromEntries(fields),
      );
      reset();
      client.setQueryData(["session"], user);
    } catch (error) {
      failure(error);
      throw error;
    }
  }
  async function logout() {
    try {
      await api("/auth/logout", "POST", undefined, false);
      reset();
      return true;
    } catch (e) {
      failure(e);
      return false;
    }
  }
  async function refresh(scope?: string) {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["dashboard"] }),
      ...(currentUser?.role === "trainer"
        ? [client.invalidateQueries({ queryKey: ["trainer-progress", currentUser.userId] })]
        : []),
      ...(scope ? [client.invalidateQueries({ queryKey: [scope] })] : []),
    ]);
  }
  async function run<T>(
    action: () => Promise<T>,
    success: string | ((result: T) => string) = "Changes saved",
    scope?: string,
  ) {
    if (!currentUser) return { ok: false, error: "Please sign in" };
    try {
      const result = await action();
      await refresh(scope);
      setNoticeError(false);
      notice(typeof success === "function" ? success(result) : success);
      return { ok: true, error: undefined };
    } catch (e) {
      const result = failure(e);
      if (e instanceof ApiError && [404, 409].includes(e.status))
        await refresh(scope);
      return result;
    }
  }
  const mutate = (
    path: string,
    method: string,
    body?: unknown,
    success?: string,
  ) =>
    run(
      () => api(path, method, body),
      success,
      path.startsWith("/admin/")
        ? "roster"
        : path.startsWith("/exercises") || path.startsWith("/equipment")
          ? "exercises"
          : path.startsWith("/workouts")
            ? "versions"
            : undefined,
    );
  const createAccount = (body: Record<string, unknown>) =>
    run(
      () => api<{ user_code: string }>("/admin/users", "POST", body),
      (account) => "Account created · User ID " + account.user_code,
      "roster",
    );

  const drafts = useMemo(() => {
    if (!Object.keys(dirty).length) return data.draftPlans;
    const edited = { ...data.draftPlans };
    for (const [code, plan] of Object.entries(dirty)) {
      if (edited[code]?.version_id === plan.version_id) edited[code] = plan;
    }
    return edited;
  }, [data.draftPlans, dirty]);
  const activeTrainee =
    data.trainees.find((t) => t.trainee_id === selected) ?? data.trainees[0];

  async function saveConstraintsAndGenerate(
    input: TraineeConstraintPayload & { gender?: Gender },
  ) {
    const { trainee_id, gender, ...profile } = input;
    let detail = "Draft saved for trainer review";
    let abstained = false;
    let source: string | undefined;
    let plan: WorkoutPlan | undefined;
    const result = await run(
      async () => {
        await api("/trainer/trainees/" + trainee_id, "PATCH", {
          ...profile,
          gender,
        });
        if (!profile.restriction_data_confirmed) {
          detail =
            "Preferences saved. Confirm injury screening before generating a workout draft.";
          abstained = true;
          return;
        }
        const reply = await api<
          WorkoutPlan | { missing_information: string[] }
        >("/workouts/generate", "POST", { trainee_id, ...profile });
        if ("missing_information" in reply) {
          abstained = true;
          detail = reply.missing_information.join(" ");
        } else {
          plan = reply;
          source = reply.source;
          detail = `${reply.source} draft (${reply.version}) generated for trainer review.`;
        }
      },
      "Profile saved",
      "versions",
    );
    setNoticeError(!result.ok);
    notice(result.error ?? detail);
    return {
      ok: result.ok,
      abstained,
      error: !result.ok,
      source,
      plan,
      message: result.error ?? detail,
    };
  }

  function updateDraftDays(id: string, days: WorkoutDay[]) {
    const draft = drafts[id];
    if (!draft) return notice("Request a revision to edit an approved plan.");
    setDirty((old) => ({ ...old, [id]: { ...draft, days } }));
    setNoticeError(false);
    notice("Unsaved draft changes. Save or approve to persist.");
  }

  function updateExerciseField(
    id: string,
    day: number,
    exercise: string,
    patch: Partial<PlannedExercise>,
  ) {
    const draft = drafts[id];
    if (!draft) return notice("Request a revision to edit an approved plan.");
    const days = draft.days.map((d) =>
      d.day_number !== day
        ? d
        : {
            ...d,
            exercises: d.exercises.map((e) =>
              e.id === exercise ? { ...e, ...patch } : e,
            ),
          },
    );
    updateDraftDays(id, days);
  }
  async function persist(id: string) {
    const draft = drafts[id];
    if (dirty[id] !== draft) return draft;
    const days = draft.days.map((d) => ({
      ...d,
      exercises: d.exercises.map(
        ({ exercise_id, sets, reps, rpe, rest_seconds }) => ({
          exercise_id,
          sets,
          reps,
          rpe,
          rest_seconds,
        }),
      ),
    }));
    return api<WorkoutPlan>("/workouts/" + draft.id + "/draft", "PATCH", {
      version_id: draft.version_id,
      days,
    });
  }
  const decide = (id: string, decision: string, reason?: string) =>
    run(
      async () => {
        const plan =
          drafts[id] && decision !== "reject"
            ? await persist(id)
            : (drafts[id] ?? data.activePlans[id]);
        await api("/workouts/" + plan.id + "/" + decision, "POST", {
          version_id: plan.version_id,
          reason,
        });
      },
      "Plan updated",
      "versions",
    );

  return {
    ...data,
    draftPlans: drafts,
    currentUser,
    role: currentUser?.role,
    destination,
    finishPasswordChange,
    authReady,
    isAuthenticated: !!currentUser,
    trainer: data.trainers[0],
    activeTrainee,
    setActiveTraineeId,
    loginAs,
    logout,
    noticeError,
    lastSyncNotice,
    clearSyncNotice: () => notice(null),
    dashboardPending: !!currentUser && dashboard.isPending,
    loadError: session.error ?? (!dashboard.data ? dashboard.error : null),
    retryLoad: () => (session.error ? session.refetch() : dashboard.refetch()),
    mutate,
    saveConstraintsAndGenerate,
    updateDraftDays,
    updateExerciseField,
    createTrainerAccount: ({ passcode, ...v }: AdminCreateTrainerValues) =>
      createAccount({
        ...v,
        password: passcode,
        email: v.email || null,
        facility: v.facility || undefined,
        role: "trainer",
      }),
    createTraineeAccount: ({ passcode, ...v }: AdminCreateTraineeValues) =>
      createAccount({
        ...v,
        password: passcode,
        email: v.email || null,
        assigned_trainer_id: v.assigned_trainer_id || null,
        role: "trainee",
      }),
    deleteTrainerAccount: (id: string, to?: string) =>
      mutate(
        "/admin/users/" +
          id +
          (to ? "?reassign_to=" + encodeURIComponent(to) : ""),
        "DELETE",
      ),
    deleteTraineeAccount: (id: string) =>
      mutate("/admin/users/" + id, "DELETE"),
    assignTraineeToTrainer: (trainee_id: string, trainer_id: string) =>
      mutate("/admin/assign-trainer", "POST", { trainee_id, trainer_id }),
    toggleEquipmentStatus: (key: EquipmentType) => {
      const row = data.equipmentInventory.find((e) => e.type === key);
      if (row)
        return mutate("/equipment/" + row.id, "PATCH", {
          is_available: row.status !== "Available",
        });
    },
    saveDraft: (id: string) =>
      run(() => persist(id), "Draft saved", "versions"),
    approvePlan: (id: string) => decide(id, "approve"),
    requestRevision: (id: string, reason: string) =>
      decide(id, "revise", reason),
    rejectPlan: (id: string, reason: string) => decide(id, "reject", reason),
    markFeedbackReviewed: (id: string) =>
      mutate("/trainer/feedback/" + id + "/review", "POST"),
    submitSessionLog: (p: {
      version_id: string;
      day_number: number;
      status: "Completed" | "Missed";
      feedback?: SessionFeedbackPayload;
    }) => mutate("/trainee/workout/log", "POST", p),
  };
}

const Context = createContext<ReturnType<typeof useWorkspace> | null>(null);
function Workspace({ children }: { children: React.ReactNode }) {
  const value = useWorkspace();
  return (
    <Context.Provider value={value}>
      <React.Fragment key={value.currentUser?.userId ?? "guest"}>
        {children}
      </React.Fragment>
    </Context.Provider>
  );
}

export function CoachPlanProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30000, retry: false, refetchOnReconnect: true },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <Workspace>{children}</Workspace>
    </QueryClientProvider>
  );
}

export function useCoachPlan() {
  const value = useContext(Context);
  if (!value) throw new Error("CoachPlan provider required");
  return value;
}
