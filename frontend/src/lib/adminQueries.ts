import { queryOptions } from "@tanstack/react-query";
import { api } from "./apiClient";
import type { ExerciseCatalogItem, ManagedAccount } from "./schemas";

export type AccountRow = ManagedAccount & { assignedCount?: number };
export type Choices = {
  coaches: { id: string; name: string }[];
  trainerId: string;
  traineeId: string;
};
type Page = {
  choices: Choices;
  items: AccountRow[];
  page: number;
  size: number;
  total: number;
};
// Let short, keyed reads finish in cache across Strict Mode remounts.
export const rosterOptions = (q = "", role = "", status = "", page = 1) =>
  queryOptions({
    queryKey: ["roster", "page", q, role, status, page],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        size: "10",
        include_choices: "true",
      });
      if (q) params.set("q", q);
      if (role) params.set("role", role);
      if (status) params.set("status", status);
      return api<Page>("/admin/roster?" + params);
    },
  });
export const exerciseOptions = queryOptions({
  queryKey: ["exercises"],
  staleTime: 60000,
  queryFn: () => api<ExerciseCatalogItem[]>("/exercises"),
});
