import { type z } from "zod";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Calls the API on the same origin and validates the answer with the shared contract (ADR 0002). */
export async function apiGet<T extends z.ZodType>(
  path: string,
  schema: T,
  fetcher: typeof fetch = fetch,
): Promise<z.infer<T>> {
  const response = await fetcher(`/api${path}`, {
    headers: { Accept: "application/json" },
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new ApiError(response.status, `GET ${path} failed with ${response.status}`);
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ApiError(response.status, `GET ${path} returned an unexpected shape`);
  }
  return parsed.data;
}
