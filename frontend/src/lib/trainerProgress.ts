import { queryOptions } from "@tanstack/react-query";
import { api } from "./apiClient";
import type { SessionFeedbackPayload, WeeklyAdherencePoint } from "./schemas";

type Totals = Omit<WeeklyAdherencePoint, "week"> & {
  pending: number;
  discomfort: number;
};
type Choice = { trainee_id: string; name: string; is_active: boolean };
export type Person = Choice &
  Totals & {
    goal: string | null;
    version_number: number | null;
    status: string | null;
    attention: boolean;
    last_completed: string | null;
    last_activity: string | null;
  };
export type ProgressReport = {
  summary: Totals & { assigned: number; active: number; attention: number };
  start: string;
  end: string;
  page: number;
  size: number;
  total: number;
  trainees: Person[];
  choices: Choice[];
  weekly: WeeklyAdherencePoint[];
  history: {
    id: string;
    date: string;
    trainee_id: string;
    name: string;
    status: "Completed" | "Missed";
    day_label: string;
    plan_version: string;
    exercises: string[];
    feedback: SessionFeedbackPayload | null;
    trainer_reviewed: boolean;
  }[];
};

export const defaults = {
  period: "6w",
  trainee_id: "",
  q: "",
  start: "",
  end: "",
  page: 1,
};

export function progressOptions(userId: string, filters = defaults) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value) params.set(key, String(value));
  return queryOptions({
    queryKey: ["trainer-progress", userId, filters],
    queryFn: async ({ signal }) => ({
      filters,
      ...(await api<ProgressReport>(
        "/trainer/progress?" + params,
        "GET",
        undefined,
        true,
        signal,
      )),
    }),
    staleTime: 30000,
    refetchInterval: 60000,
    gcTime: 120000,
  });
}
