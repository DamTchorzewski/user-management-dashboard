import { errorResponseSchema, type SessionToken, sessionTokenSchema } from "@umd/schemas";
import { type z } from "zod";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The access token lives only in memory (ADR 0004); the refresh token is an HttpOnly cookie. */
let accessToken: string | null = null;
let refreshing: Promise<SessionToken | null> | null = null;
const sessionListeners = new Set<(session: SessionToken | null) => void>();

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/** Called with the new session after a refresh, or null when the session has ended. */
export function onSessionChange(listener: (session: SessionToken | null) => void): () => void {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

async function errorOf(response: Response, fallback: string): Promise<ApiError> {
  const body = errorResponseSchema.safeParse(await response.json().catch(() => null));
  return body.success
    ? new ApiError(response.status, body.data.message, body.data.errors ?? [])
    : new ApiError(response.status, fallback);
}

/** Rotates the refresh cookie for a new access token; one request at a time. */
export function refreshSession(fetcher: typeof fetch = fetch): Promise<SessionToken | null> {
  refreshing ??= (async () => {
    try {
      const response = await fetcher("/api/auth/refresh", {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      const parsed = response.ok ? sessionTokenSchema.safeParse(await response.json()) : null;
      const session = parsed?.success ? parsed.data : null;
      setAccessToken(session?.accessToken ?? null);
      for (const listener of sessionListeners) listener(session);
      return session;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  fetcher?: typeof fetch;
}

/** Sends a request with the access token; a 401 refreshes the session once and retries. */
export async function apiFetch(path: string, options: RequestOptions = {}): Promise<Response> {
  const fetcher = options.fetcher ?? fetch;
  const send = () =>
    fetcher(`/api${path}`, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(options.body !== undefined && { "Content-Type": "application/json" }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
    });
  let response = await send();
  if (response.status === 401 && accessToken && !path.startsWith("/auth/")) {
    const session = await refreshSession(fetcher);
    if (session) response = await send();
  }
  if (!response.ok) {
    throw await errorOf(
      response,
      `${options.method ?? "GET"} ${path} failed with ${response.status}`,
    );
  }
  return response;
}

/** Calls the API and validates the answer with the shared contract (ADR 0002). */
export async function api<T extends z.ZodType>(
  path: string,
  schema: T,
  options: RequestOptions = {},
): Promise<z.infer<T>> {
  const response = await apiFetch(path, options);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      `${options.method ?? "GET"} ${path} returned an unexpected shape`,
    );
  }
  return parsed.data;
}

/** A request without an answer body (204). */
export async function apiSend(path: string, options: RequestOptions = {}): Promise<void> {
  await apiFetch(path, options);
}

export function apiGet<T extends z.ZodType>(
  path: string,
  schema: T,
  fetcher: typeof fetch = fetch,
): Promise<z.infer<T>> {
  return api(path, schema, { fetcher });
}

/** A query string from the set values, in a stable order. */
/** Saves a file the API sends (it needs the access token, so not a plain link). */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const response = await apiFetch(path);
  const blob = await response.blob();
  const name =
    /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ??
    fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}
