import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  builtInRoles,
  type CreateRole,
  hasAll,
  matrixFor,
  type RoleInfo,
  type Simulation,
  SUPERADMIN,
  type UpdateRole,
} from "@umd/schemas";
import { and, asc, count, eq, gt, isNull, or, sql } from "drizzle-orm";
import { AuditService } from "../audit/audit.service.js";
import { type AuthContext } from "../auth/auth-context.js";
import { DATABASE, type Database } from "../db/database.js";
import { loadPrincipal } from "../auth/principal.js";
import { accessTokens, type RoleRow, roles, users } from "../db/schema.js";

const builtInOrder = builtInRoles.map((role) => role.key as string);

function toRole(row: RoleRow, userCount: number): RoleInfo {
  return {
    key: row.key,
    name: row.name,
    description: row.description,
    permissions: row.permissions as RoleInfo["permissions"],
    builtIn: row.builtIn,
    userCount,
    createdAt: row.createdAt.toISOString(),
  };
}

function auditRole(row: RoleRow): Record<string, unknown> {
  return {
    key: row.key,
    name: row.name,
    description: row.description,
    permissions: row.permissions,
  };
}

/** Built-in roles are read-only; custom roles hold any permissions the editor holds (ADR 0008). */
@Injectable()
export class RolesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** "Simulate as user X": what the user's role allows, cell by cell, and what each of their live tokens keeps. */
  async simulate(userId: string): Promise<Simulation> {
    const principal = await loadPrincipal(this.db, userId);
    if (!principal) throw new NotFoundException("User not found.");
    const { user, role } = principal;
    const canSignIn = user.status === "active";
    const held = canSignIn ? principal.permissions : [];
    const now = new Date();
    const tokens = await this.db
      .select()
      .from(accessTokens)
      .where(
        and(
          eq(accessTokens.userId, userId),
          isNull(accessTokens.revokedAt),
          or(isNull(accessTokens.expiresAt), gt(accessTokens.expiresAt, now)),
        ),
      )
      .orderBy(asc(accessTokens.createdAt));
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: role.key,
        roleName: role.name,
        status: user.status,
      },
      canSignIn,
      permissions: held,
      matrix: matrixFor(held),
      canImpersonate: canSignIn && role.key === SUPERADMIN,
      managesSuperAdmins: canSignIn && role.key === SUPERADMIN,
      tokens: tokens.map((token) => ({
        id: token.id,
        name: token.name,
        prefix: token.prefix,
        expiresAt: token.expiresAt?.toISOString() ?? null,
        permissions: held.filter((permission) => token.scopes.includes(permission)),
      })),
    };
  }

  async list(): Promise<RoleInfo[]> {
    const rows = await this.db
      .select({ role: roles, userCount: sql<number>`cast(count(${users.id}) as int)` })
      .from(roles)
      .leftJoin(users, sql`${users.roleKey} = ${roles.key} and ${users.status} <> 'deleted'`)
      .groupBy(roles.key)
      .orderBy(asc(roles.createdAt), asc(roles.name));
    return rows
      .map(({ role, userCount }) => toRole(role, Number(userCount)))
      .sort((a, b) => {
        const rank = (key: string) =>
          builtInOrder.includes(key) ? builtInOrder.indexOf(key) : builtInOrder.length;
        return rank(a.key) - rank(b.key);
      });
  }

  async create(auth: AuthContext, input: CreateRole): Promise<RoleInfo> {
    this.assertHolds(auth, input.permissions);
    const [existing] = await this.db.select().from(roles).where(eq(roles.key, input.key));
    if (existing) throw new ConflictException(`A role with the key "${input.key}" exists.`);
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(roles)
        .values({ ...input, builtIn: false })
        .returning();
      await this.audit.record(
        {
          action: "role.created",
          resourceType: "role",
          resourceId: row!.key,
          resourceLabel: row!.name,
          after: auditRole(row!),
        },
        tx,
      );
      return toRole(row!, 0);
    });
  }

  async update(auth: AuthContext, key: string, input: UpdateRole): Promise<RoleInfo> {
    const row = await this.editable(auth, key);
    if (input.permissions) this.assertHolds(auth, input.permissions);
    return this.db.transaction(async (tx) => {
      const [updated] = await tx.update(roles).set(input).where(eq(roles.key, key)).returning();
      await this.audit.record(
        {
          action: "role.updated",
          resourceType: "role",
          resourceId: key,
          resourceLabel: updated!.name,
          before: auditRole(row),
          after: auditRole(updated!),
        },
        tx,
      );
      const [{ total } = { total: 0 }] = await tx
        .select({ total: count() })
        .from(users)
        .where(eq(users.roleKey, key));
      return toRole(updated!, total);
    });
  }

  async remove(auth: AuthContext, key: string): Promise<void> {
    const row = await this.editable(auth, key);
    const [{ total } = { total: 0 }] = await this.db
      .select({ total: count() })
      .from(users)
      .where(eq(users.roleKey, key));
    if (total > 0) {
      throw new ConflictException(
        `${total} user(s) have this role (deleted ones included). Give them another role first.`,
      );
    }
    await this.db.transaction(async (tx) => {
      await tx.delete(roles).where(eq(roles.key, key));
      await this.audit.record(
        {
          action: "role.deleted",
          resourceType: "role",
          resourceId: key,
          resourceLabel: row.name,
          before: auditRole(row),
        },
        tx,
      );
    });
  }

  private async editable(auth: AuthContext, key: string): Promise<RoleRow> {
    const [row] = await this.db.select().from(roles).where(eq(roles.key, key));
    if (!row) throw new NotFoundException("Role not found.");
    if (row.builtIn) throw new BadRequestException("Built-in roles cannot be changed.");
    if (auth.user.roleKey === key) throw new ForbiddenException("You cannot change your own role.");
    return row;
  }

  private assertHolds(auth: AuthContext, permissions: readonly string[]): void {
    if (!hasAll(auth.permissions, permissions)) {
      throw new ForbiddenException("A role can only hold permissions you hold yourself.");
    }
  }
}
