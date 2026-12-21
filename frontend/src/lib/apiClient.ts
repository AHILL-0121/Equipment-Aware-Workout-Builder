const base =
  (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
    /\/$/,
    "",
  ) + "/api";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let refreshing: Promise<unknown> | undefined;

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  retry = true,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(base + path, {
      method,
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-CoachPlan": "1" },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(25000)])
        : AbortSignal.timeout(25000),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      "Cannot reach CoachPlan. Check your connection and retry.",
      0,
    );
  }
  if (
    !signal?.aborted &&
    response.status === 401 &&
    retry &&
    !["/auth/login", "/auth/logout", "/auth/refresh"].includes(path)
  ) {
    refreshing ??= api("/auth/refresh", "POST", undefined, false).finally(
      () => {
        refreshing = undefined;
      },
    );
    await refreshing;
    return api<T>(path, method, body, false, signal);
  }
  const data = await response.json().catch(() => null);
  if (
    !response.ok ||
    (data === null &&
      response.headers.get("content-type")?.includes("text/html"))
  ) {
    throw new ApiError(
      data?.detail ?? "Request failed. Please retry.",
      response.status,
    );
  }
  return data as T;
}
