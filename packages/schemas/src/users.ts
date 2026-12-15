import { z } from "zod";
import { isoDateTimeSchema, pagedSchema, pageQuerySchema, sortOrderSchema } from "./common";
import { roleKeySchema } from "./roles";

/**
 * `invited`: created, has not set a password yet; `active`: can sign in; `suspended`: kept, cannot sign in;
 * `deleted`: soft-deleted, hidden from the list unless asked for, cannot sign in.
 */
export const userStatuses = ["active", "invited", "suspended", "deleted"] as const;

export const userStatusSchema = z.enum(userStatuses).meta({ id: "UserStatus" });

export type UserStatus = z.infer<typeof userStatusSchema>;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "Enter a valid e-mail address." }).max(254));

export const nameSchema = z
  .string()
  .trim()
  .min(1, { message: "Enter a name." })
  .max(100, { message: "Use at most 100 characters." });

export const userSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
    role: z.string().describe("Key of the user's role."),
    status: userStatusSchema,
    twoFactorEnabled: z.boolean(),
    passkeyCount: z.number().int().nonnegative().describe("Registered passkeys (WebAuthn)."),
    lastLoginAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .meta({ id: "User" });

export type User = z.infer<typeof userSchema>;

/** Creates an invited user and e-mails the invitation (valid 24 hours). */
export const createUserSchema = z
  .object({ email: emailSchema, name: nameSchema, role: roleKeySchema.default("viewer") })
  .meta({ id: "CreateUser" });

export type CreateUser = z.infer<typeof createUserSchema>;

/** `status` may move between `active` and `suspended`, or restore a `deleted` user; `invited` is never set by hand. */
export const updateUserSchema = z
  .object({
    name: nameSchema,
    role: roleKeySchema,
    status: z.enum(["active", "suspended"]),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Change at least one field." })
  .meta({ id: "UpdateUser" });

export type UpdateUser = z.infer<typeof updateUserSchema>;

export const userSortFields = [
  "name",
  "email",
  "role",
  "status",
  "createdAt",
  "lastLoginAt",
] as const;

export type UserSortField = (typeof userSortFields)[number];

export interface SortKey<F extends string = UserSortField> {
  field: F;
  order: "asc" | "desc";
}

/** `name:asc,createdAt:desc` → a list of sort keys, at most 3, each field once. */
export function sortListSchema<F extends string>(fields: readonly [F, ...F[]], fallback: string) {
  return z
    .string()
    .trim()
    .default(fallback)
    .transform((value, ctx): SortKey<F>[] => {
      const keys: SortKey<F>[] = [];
      for (const part of value.split(",").filter(Boolean)) {
        const [field, order = "asc"] = part.split(":");
        if (!fields.includes(field as F) || !sortOrderSchema.safeParse(order).success) {
          ctx.addIssue({ code: "custom", message: `Unknown sort "${part}".` });
          return z.NEVER;
        }
        if (keys.some((key) => key.field === field)) continue;
        keys.push({ field: field as F, order: order as "asc" | "desc" });
      }
      if (keys.length > 3) {
        ctx.addIssue({ code: "custom", message: "Sort by at most 3 columns." });
        return z.NEVER;
      }
      return keys;
    })
    .describe(`Comma-separated \`field:asc|desc\`, at most 3. Fields: ${fields.join(", ")}.`);
}

/** A comma-separated list in a query string, each item checked by `item`. */
function csvList<T extends z.ZodType<unknown, string>>(item: T) {
  return z
    .union([z.string(), z.array(z.string())])
    .transform((value) =>
      (Array.isArray(value) ? value : value.split(",")).map((part) => part.trim()).filter(Boolean),
    )
    .pipe(z.array(item).max(20));
}

const dateOnlySchema = z.iso.date({ message: "Use the YYYY-MM-DD format." });

/** The filters of the users list; the export and the bulk "all matching" use the same ones. */
export const userFiltersSchema = z.object({
  search: z.string().trim().max(100).optional().describe("Part of the name or e-mail, any case."),
  role: csvList(z.string().min(1).max(40)).optional().describe("Role keys, comma-separated."),
  status: csvList(userStatusSchema)
    .optional()
    .describe("Statuses, comma-separated. Without it, deleted users are left out."),
  createdFrom: dateOnlySchema.optional().describe("Signed up on or after this day (UTC)."),
  createdTo: dateOnlySchema.optional().describe("Signed up on or before this day (UTC)."),
});

export type UserFilters = z.infer<typeof userFiltersSchema>;

export const listUsersQuerySchema = pageQuerySchema
  .extend(userFiltersSchema.shape)
  .extend({ sort: sortListSchema(userSortFields, "createdAt:desc") })
  .meta({ id: "ListUsersQuery" });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const userPageSchema = pagedSchema(userSchema).meta({ id: "UserPage" });

export type UserPage = z.infer<typeof userPageSchema>;

export const exportFormats = ["csv", "json"] as const;

export const exportUsersQuerySchema = userFiltersSchema
  .extend({
    sort: sortListSchema(userSortFields, "createdAt:desc"),
    format: z.enum(exportFormats).default("csv"),
    ids: csvList(z.uuid()).optional().describe("Only these users (the selected rows)."),
  })
  .meta({ id: "ExportUsersQuery" });

export type ExportUsersQuery = z.infer<typeof exportUsersQuerySchema>;

export const bulkActions = ["set_role", "suspend", "activate", "delete"] as const;

export const bulkActionSchema = z
  .object({
    ids: z.array(z.uuid()).min(1, { message: "Select at least one user." }).max(500),
    action: z.enum(bulkActions),
    role: roleKeySchema.optional(),
  })
  .refine((value) => value.action !== "set_role" || value.role, {
    message: "Pick a role.",
    path: ["role"],
  })
  .meta({ id: "BulkAction" });

export type BulkAction = z.infer<typeof bulkActionSchema>;

export const bulkResultSchema = z
  .object({
    updated: z.number().int(),
    skipped: z
      .array(z.object({ id: z.uuid(), reason: z.string() }))
      .describe("Users left unchanged and why (yourself, a SuperAdmin, not found)."),
  })
  .meta({ id: "BulkResult" });

export type BulkResult = z.infer<typeof bulkResultSchema>;

/** Columns of an import file: `email,name,role`; the role may be empty (viewer). */
export const importRowSchema = z.object({
  email: emailSchema,
  name: nameSchema,
  role: z.preprocess(
    (value) => (value === undefined || value === "" ? "viewer" : value),
    roleKeySchema,
  ),
});

export type ImportRow = z.infer<typeof importRowSchema>;

export const importRequestSchema = z
  .object({
    csv: z
      .string()
      .min(1, { message: "The file is empty." })
      .max(2_000_000, { message: "Use a file of at most 2 MB." }),
    sendInvitations: z.boolean().default(false),
  })
  .meta({ id: "ImportRequest" });

export type ImportRequest = z.infer<typeof importRequestSchema>;

export const importReportSchema = z
  .object({
    committed: z.boolean().describe("False for a dry run, or when a row has an error."),
    total: z.number().int(),
    valid: z.number().int(),
    created: z.number().int(),
    rows: z.array(
      z.object({
        line: z.number().int().describe("Line in the file, the header is line 1."),
        email: z.string(),
        errors: z.array(z.string()),
      }),
    ),
  })
  .meta({ id: "ImportReport" });

export type ImportReport = z.infer<typeof importReportSchema>;
