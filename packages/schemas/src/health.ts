import { z } from "zod";

/** `GET /api/health`: liveness of the API and, from M1, of its database. */
export const healthResponseSchema = z
  .object({
    status: z.enum(["ok", "degraded"]),
    version: z.string().min(1),
    uptimeSeconds: z.number().int().nonnegative(),
  })
  .meta({ id: "HealthResponse" });

export type HealthResponse = z.infer<typeof healthResponseSchema>;
