import { z } from "zod";
import { isoDateTimeSchema, pagedSchema, pageQuerySchema, sortOrderSchema } from "./common";
import { roleSchema } from "./roles";

/** `invited`: created, never signed in; `active`: can sign in; `disabled`: kept, cannot sign in. */
export const userStatuses = ["invited", "active", "disabled"] as const;

export const userStatusSchema = z.enum(userStatuses).meta({ id: "UserStatus" });

export type UserStatus = z.infer<typeof userStatusSchema>;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "Enter a valid e-mail address." }).max(254));

const nameSchema = z
  .string()
  .trim()
  .min(1, { message: "Enter a name." })
  .max(100, { message: "Use at most 100 characters." });

export const userSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
    role: roleSchema,
    status: userStatusSchema,
    lastLoginAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .meta({ id: "User" });

export type User = z.infer<typeof userSchema>;

export const createUserSchema = z
  .object({ email: emailSchema, name: nameSchema, role: roleSchema.default("viewer") })
  .meta({ id: "CreateUser" });

export type CreateUser = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({ name: nameSchema, role: roleSchema, status: userStatusSchema })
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

export const listUsersQuerySchema = pageQuerySchema
  .extend({
    search: z.string().trim().max(100).optional().describe("Part of the name or e-mail, any case."),
    role: roleSchema.optional(),
    status: userStatusSchema.optional(),
    sort: z.enum(userSortFields).default("createdAt"),
    order: sortOrderSchema.default("desc"),
  })
  .meta({ id: "ListUsersQuery" });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const userPageSchema = pagedSchema(userSchema).meta({ id: "UserPage" });

export type UserPage = z.infer<typeof userPageSchema>;
