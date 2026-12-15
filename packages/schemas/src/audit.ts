import { z } from "zod";
import { isoDateTimeSchema, pagedSchema, pageQuerySchema } from "./common";
import { permissionSchema } from "./roles";
import { exportFormats, sortListSchema } from "./users";

/** Every action the audit log records. */
export const auditActions = [
  "auth.login",
  "auth.login_failed",
  "auth.logout",
  "auth.logout_all",
  "auth.password_changed",
  "auth.password_reset",
  "auth.refresh_reused",
  "auth.two_factor_enabled",
  "auth.two_factor_disabled",
  "auth.recovery_codes_regenerated",
  "auth.session_revoked",
  "auth.passkey_added",
  "auth.passkey_renamed",
  "auth.passkey_removed",
  "user.created",
  "user.invited",
  "user.invitation_accepted",
  "user.updated",
  "user.deleted",
  "user.imported",
  "user.exported",
  "user.impersonation_started",
  "role.created",
  "role.updated",
  "role.deleted",
  "token.created",
  "token.revoked",
  "webhook.created",
  "webhook.updated",
  "webhook.deleted",
  "webhook.secret_rotated",
  "audit.exported",
] as const;

export const auditActionSchema = z.enum(auditActions).meta({ id: "AuditAction" });

export type AuditAction = z.infer<typeof auditActionSchema>;

export const auditResourceTypes = [
  "user",
  "role",
  "session",
  "token",
  "passkey",
  "webhook",
  "system",
] as const;

export const jsonObjectSchema = z.record(z.string(), z.unknown());

export const auditEntrySchema = z
  .object({
    id: z.uuid(),
    createdAt: isoDateTimeSchema,
    action: auditActionSchema,
    actor: z.object({ id: z.uuid(), name: z.string(), email: z.string() }).nullable(),
    impersonator: z.object({ id: z.uuid(), name: z.string(), email: z.string() }).nullable(),
    resourceType: z.enum(auditResourceTypes),
    resourceId: z.string().nullable(),
    resourceLabel: z.string().nullable().describe("E-mail or name of the resource at the time."),
    ip: z.string().nullable(),
    userAgent: z.string().nullable(),
    before: jsonObjectSchema.nullable(),
    after: jsonObjectSchema.nullable(),
    diff: z
      .array(z.object({ field: z.string(), before: z.unknown(), after: z.unknown() }))
      .describe("Changed fields only."),
  })
  .meta({ id: "AuditEntry" });

export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditFiltersSchema = z.object({
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .describe("Part of the actor's or resource's e-mail."),
  action: auditActionSchema.optional(),
  actorId: z.uuid().optional(),
  resourceType: z.enum(auditResourceTypes).optional(),
  resourceId: z.string().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const listAuditQuerySchema = pageQuerySchema
  .extend(auditFiltersSchema.shape)
  .extend({ sort: sortListSchema(["createdAt", "action"] as const, "createdAt:desc") })
  .meta({ id: "ListAuditQuery" });

export type ListAuditQuery = z.infer<typeof listAuditQuerySchema>;

/** The filtered log as a file: the same filters and sort as the list, no paging. */
export const exportAuditQuerySchema = auditFiltersSchema
  .extend({
    sort: sortListSchema(["createdAt", "action"] as const, "createdAt:desc"),
    format: z.enum(exportFormats).default("csv"),
  })
  .meta({ id: "ExportAuditQuery" });

export type ExportAuditQuery = z.infer<typeof exportAuditQuerySchema>;

export const auditPageSchema = pagedSchema(auditEntrySchema).meta({ id: "AuditPage" });

export type AuditPage = z.infer<typeof auditPageSchema>;

/** Field-by-field difference of two flat records (nested values compared as JSON). */
export function diffRecords(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): { field: string; before: unknown; after: unknown }[] {
  const fields = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const changes: { field: string; before: unknown; after: unknown }[] = [];
  for (const field of [...fields].sort()) {
    const was = before?.[field] ?? null;
    const now = after?.[field] ?? null;
    if (JSON.stringify(was) !== JSON.stringify(now))
      changes.push({ field, before: was, after: now });
  }
  return changes;
}

export const statsOverviewSchema = z
  .object({
    users: z.object({
      total: z.number().int(),
      active: z.number().int(),
      invited: z.number().int(),
      suspended: z.number().int(),
      activeLast30Days: z.number().int().describe("Signed in during the last 30 days."),
    }),
    signups: z.object({
      last30Days: z.number().int(),
      previous30Days: z.number().int(),
      daily: z.array(z.object({ date: z.iso.date(), count: z.number().int() })),
    }),
    roles: z.array(z.object({ key: z.string(), name: z.string(), count: z.number().int() })),
    security: z.object({
      activeUsers: z.number().int(),
      twoFactorUsers: z.number().int().describe("Active users with TOTP on."),
      passkeyUsers: z.number().int().describe("Active users with at least one passkey."),
      protectedUsers: z.number().int().describe("Active users with TOTP or a passkey."),
    }),
    audit: z.object({
      last24Hours: z.number().int(),
      hourly: z
        .array(z.object({ hour: isoDateTimeSchema, count: z.number().int() }))
        .describe("The last 24 hours, oldest first."),
    }),
    failedLogins: z.object({
      last24Hours: z.number().int(),
      recent: z.array(
        z.object({
          email: z.string(),
          ip: z.string().nullable(),
          reason: z.string(),
          createdAt: isoDateTimeSchema,
        }),
      ),
    }),
  })
  .meta({ id: "StatsOverview" });

export type StatsOverview = z.infer<typeof statsOverviewSchema>;

export const accessTokenSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    prefix: z.string().describe("The first characters, to recognise the token."),
    scopes: z.array(permissionSchema),
    expiresAt: isoDateTimeSchema.nullable(),
    lastUsedAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
    uses30Days: z
      .number()
      .int()
      .nonnegative()
      .describe("Requests made with it in the last 30 days."),
  })
  .meta({ id: "AccessToken" });

export type AccessToken = z.infer<typeof accessTokenSchema>;

export const accessTokenListSchema = z.array(accessTokenSchema).meta({ id: "AccessTokenList" });

export const createAccessTokenSchema = z
  .object({
    name: z.string().trim().min(1, { message: "Enter a name." }).max(60),
    scopes: z.array(permissionSchema).min(1, { message: "Pick at least one scope." }),
    expiresInDays: z
      .union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)])
      .nullable()
      .describe("Null = never expires."),
  })
  .meta({ id: "CreateAccessToken" });

export type CreateAccessToken = z.infer<typeof createAccessTokenSchema>;

export const createdAccessTokenSchema = z
  .object({ token: accessTokenSchema, secret: z.string().describe("Shown once.") })
  .meta({ id: "CreatedAccessToken" });

export type CreatedAccessToken = z.infer<typeof createdAccessTokenSchema>;

/** One request made with an access token (kept 90 days). */
export const accessTokenUseSchema = z
  .object({
    id: z.uuid(),
    createdAt: isoDateTimeSchema,
    method: z.string(),
    path: z.string(),
    status: z.number().int(),
    ip: z.string().nullable(),
  })
  .meta({ id: "AccessTokenUse" });

export type AccessTokenUse = z.infer<typeof accessTokenUseSchema>;

export const accessTokenUseListSchema = z
  .array(accessTokenUseSchema)
  .meta({ id: "AccessTokenUseList" });
