import { z } from "zod";

/** Fixed roles of v1, highest first (ADR 0005). */
export const roles = ["owner", "admin", "manager", "viewer"] as const;

export const roleSchema = z.enum(roles).meta({ id: "Role" });

export type Role = z.infer<typeof roleSchema>;

/** Rank used by the permission rules: a lower number outranks a higher one. */
export function roleRank(role: Role): number {
  return roles.indexOf(role);
}

/** True when `actor` is strictly above `target`. */
export function outranks(actor: Role, target: Role): boolean {
  return roleRank(actor) < roleRank(target);
}
