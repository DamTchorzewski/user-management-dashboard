import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type BulkAction,
  type BulkResult,
  canGrantRole,
  canManageUser,
  type CreateUser,
  type ImportReport,
  type ImportRequest,
  importRowSchema,
  type ListUsersQuery,
  type SortKey,
  SUPERADMIN,
  type UpdateUser,
  type User,
  type UserFilters,
  type UserPage,
  type UserSortField,
} from "@umd/schemas";
import { parse } from "csv-parse/sync";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { AuditService } from "../audit/audit.service.js";
import { type AuthContext } from "../auth/auth-context.js";
import { AuthService } from "../auth/auth.service.js";
import { DATABASE, type Database, type Executor } from "../db/database.js";
import { roles, type UserRow, users } from "../db/schema.js";
import { AccessTokensService } from "../tokens/access-tokens.service.js";
import { auditUser, toUser } from "./users.mapper.js";

const sortColumns = {
  name: users.name,
  email: users.email,
  role: users.roleKey,
  status: users.status,
  createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt,
} as const;

/** Escapes the LIKE wildcards so a search for `50%` finds the text, not everything. */
export function likePattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** WHERE of the users list: deleted users only when the status filter asks for them. */
export function userFilters(filters: UserFilters & { ids?: string[] }): SQL | undefined {
  const where: SQL[] = [];
  if (filters.search) {
    const pattern = likePattern(filters.search);
    where.push(or(ilike(users.name, pattern), ilike(users.email, pattern))!);
  }
  if (filters.role?.length) where.push(inArray(users.roleKey, filters.role));
  if (filters.status?.length) where.push(inArray(users.status, filters.status));
  else where.push(ne(users.status, "deleted"));
  if (filters.createdFrom)
    where.push(gte(users.createdAt, new Date(`${filters.createdFrom}T00:00:00Z`)));
  if (filters.createdTo) {
    const next = new Date(`${filters.createdTo}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    where.push(lt(users.createdAt, next));
  }
  if (filters.ids?.length) where.push(inArray(users.id, filters.ids));
  return and(...where);
}

/** ORDER BY of the users list; never-signed-in users last; the id keeps the order stable between pages. */
export function userOrder(sort: SortKey<UserSortField>[]): SQL[] {
  const order = sort.map(({ field, order }) => {
    const column = sortColumns[field];
    if (field === "lastLoginAt") return sql`${column} ${sql.raw(order)} nulls last`;
    return order === "asc" ? asc(column) : desc(column);
  });
  return [...order, asc(users.id)];
}

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } }).cause ?? error;
  return (cause as { code?: string }).code === UNIQUE_VIOLATION;
}

function actorOf(auth: AuthContext) {
  return { id: auth.user.id, roleKey: auth.user.roleKey, permissions: auth.permissions };
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly tokens: AccessTokensService,
  ) {}

  async list(query: ListUsersQuery): Promise<UserPage> {
    const where = userFilters(query);
    const [rows, [{ total } = { total: 0 }]] = await Promise.all([
      this.db
        .select()
        .from(users)
        .where(where)
        .orderBy(...userOrder(query.sort))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(users).where(where),
    ]);
    return { items: rows.map(toUser), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string): Promise<User> {
    return toUser(await this.row(id));
  }

  /** Creates an invited user and e-mails the invitation link. */
  async create(auth: AuthContext, input: CreateUser): Promise<User> {
    const role = await this.grantableRole(auth, input.role);
    try {
      const row = await this.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({ email: input.email, name: input.name, roleKey: role.key, status: "invited" })
          .returning();
        await this.audit.record(
          {
            action: "user.invited",
            resourceType: "user",
            resourceId: created!.id,
            resourceLabel: created!.email,
            after: auditUser(created!),
          },
          tx,
        );
        await this.auth.sendInvitation(created!, auth.user.name, tx);
        return created!;
      });
      return toUser(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("A user with this e-mail exists.");
      throw error;
    }
  }

  async resendInvitation(auth: AuthContext, id: string): Promise<void> {
    const row = await this.row(id);
    this.assertCanManage(auth, row);
    if (row.status !== "invited")
      throw new BadRequestException("This user has already accepted the invitation.");
    await this.db.transaction(async (tx) => {
      await this.auth.sendInvitation(row, auth.user.name, tx);
      await this.audit.record(
        {
          action: "user.invited",
          resourceType: "user",
          resourceId: row.id,
          resourceLabel: row.email,
          after: auditUser(row),
        },
        tx,
      );
    });
  }

  async update(auth: AuthContext, id: string, input: UpdateUser): Promise<User> {
    const row = await this.row(id);
    this.assertCanManage(auth, row);
    if (input.role !== undefined && input.role !== row.roleKey)
      await this.grantableRole(auth, input.role);
    const changes: Partial<UserRow> = {};
    if (input.name !== undefined) changes.name = input.name;
    if (input.role !== undefined) changes.roleKey = input.role;
    if (input.status !== undefined && input.status !== row.status) {
      if (row.status === "invited")
        throw new BadRequestException(
          "An invited user becomes active by accepting the invitation.",
        );
      // Restoring a deleted user who never set a password puts them back to "invited".
      changes.status = input.status === "active" && !row.passwordHash ? "invited" : input.status;
      changes.deletedAt = null;
    }
    const updated = await this.db.transaction(async (tx) => this.applyChange(tx, row, changes));
    return toUser(updated);
  }

  /** Soft delete: the row stays for the audit log, the user cannot sign in. */
  async remove(auth: AuthContext, id: string): Promise<void> {
    const row = await this.row(id);
    this.assertCanManage(auth, row);
    if (row.status === "deleted") return;
    await this.db.transaction(async (tx) => {
      await this.applyChange(tx, row, { status: "deleted", deletedAt: new Date() }, "user.deleted");
    });
  }

  async bulk(auth: AuthContext, input: BulkAction): Promise<BulkResult> {
    const ids = [...new Set(input.ids)];
    const rows = await this.db.select().from(users).where(inArray(users.id, ids));
    const skipped: BulkResult["skipped"] = ids
      .filter((id) => !rows.some((row) => row.id === id))
      .map((id) => ({ id, reason: "Not found." }));
    if (input.action === "set_role") await this.grantableRole(auth, input.role!);
    let updated = 0;
    await this.db.transaction(async (tx) => {
      for (const row of rows) {
        if (!canManageUser(actorOf(auth), { id: row.id, roleKey: row.roleKey })) {
          skipped.push({
            id: row.id,
            reason:
              row.id === auth.user.id
                ? "This is you."
                : "Only a SuperAdmin can change a SuperAdmin.",
          });
          continue;
        }
        const change = this.bulkChange(input, row);
        if (!change) {
          skipped.push({ id: row.id, reason: "Nothing to change." });
          continue;
        }
        await this.applyChange(
          tx,
          row,
          change,
          input.action === "delete" ? "user.deleted" : "user.updated",
        );
        updated += 1;
      }
    });
    return { updated, skipped };
  }

  /** Every user matching the filters, in pages, for the export. */
  async *exportRows(
    filters: UserFilters & { ids?: string[]; sort: SortKey<UserSortField>[] },
  ): AsyncGenerator<User[]> {
    const where = userFilters(filters);
    for (let offset = 0; ; offset += 500) {
      const rows = await this.db
        .select()
        .from(users)
        .where(where)
        .orderBy(...userOrder(filters.sort))
        .limit(500)
        .offset(offset);
      if (rows.length === 0) return;
      yield rows.map(toUser);
      if (rows.length < 500) return;
    }
  }

  async recordExport(count: number, format: string): Promise<void> {
    await this.audit.record({
      action: "user.exported",
      resourceType: "system",
      after: { count, format },
    });
  }

  /** Validates every row; writes only with `commit` and when no row has an error. */
  async import(auth: AuthContext, input: ImportRequest, commit: boolean): Promise<ImportReport> {
    let records: Record<string, string>[];
    try {
      records = parse(input.csv, {
        columns: (header: string[]) => header.map((name) => name.trim().toLowerCase()),
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_column_count: true,
      });
    } catch (error) {
      throw new BadRequestException(`The file is not valid CSV: ${(error as Error).message}`);
    }
    const header = records.length > 0 ? Object.keys(records[0]!) : [];
    if (records.length === 0) throw new BadRequestException("The file has no rows.");
    if (!header.includes("email") || !header.includes("name")) {
      throw new BadRequestException(
        "The first line must name the columns: email,name,role (role is optional).",
      );
    }
    if (records.length > 5000) throw new BadRequestException("Import at most 5000 rows at once.");

    const allRoles = await this.db.select().from(roles);
    const emails = records
      .map((record) => (record.email ?? "").trim().toLowerCase())
      .filter(Boolean);
    const existing = new Set(
      emails.length > 0
        ? (
            await this.db
              .select({ email: users.email })
              .from(users)
              .where(inArray(users.email, emails))
          ).map((row) => row.email)
        : [],
    );
    const seen = new Set<string>();
    const valid: { email: string; name: string; role: string }[] = [];
    const rows: ImportReport["rows"] = records.map((record, index) => {
      const errors: string[] = [];
      const parsed = importRowSchema.safeParse(record);
      if (!parsed.success) {
        errors.push(
          ...parsed.error.issues.map(
            (issue) => `${issue.path.join(".") || "row"}: ${issue.message}`,
          ),
        );
      } else {
        const { email, role } = parsed.data;
        if (seen.has(email)) errors.push("email: Appears more than once in the file.");
        if (existing.has(email)) errors.push("email: A user with this e-mail exists.");
        const found = allRoles.find((candidate) => candidate.key === role);
        if (!found) errors.push(`role: No role "${role}".`);
        else if (!canGrantRole(actorOf(auth), found.key, found.permissions)) {
          errors.push(`role: You cannot give the role "${role}".`);
        }
        seen.add(email);
        if (errors.length === 0) valid.push(parsed.data);
      }
      return { line: index + 2, email: String(record.email ?? ""), errors };
    });
    const report: ImportReport = {
      committed: false,
      total: rows.length,
      valid: valid.length,
      created: 0,
      rows,
    };
    if (!commit || valid.length !== rows.length) return report;

    await this.db.transaction(async (tx) => {
      const created = await tx
        .insert(users)
        .values(
          valid.map((row) => ({
            email: row.email,
            name: row.name,
            roleKey: row.role,
            status: "invited" as const,
          })),
        )
        .returning();
      for (const row of created) {
        await this.audit.record(
          {
            action: "user.imported",
            resourceType: "user",
            resourceId: row.id,
            resourceLabel: row.email,
            after: auditUser(row),
          },
          tx,
        );
        if (input.sendInvitations) await this.auth.sendInvitation(row, auth.user.name, tx);
      }
    });
    return { ...report, committed: true, created: valid.length };
  }

  /** Starts an impersonation: SuperAdmin only, of an active user they may manage. */
  async impersonate(auth: AuthContext, id: string) {
    if (auth.user.roleKey !== SUPERADMIN)
      throw new ForbiddenException("Only a SuperAdmin can impersonate.");
    const row = await this.row(id);
    this.assertCanManage(auth, row);
    if (row.status !== "active")
      throw new BadRequestException("Only an active user can be impersonated.");
    await this.audit.record({
      action: "user.impersonation_started",
      resourceType: "user",
      resourceId: row.id,
      resourceLabel: row.email,
    });
    return this.auth.impersonationToken(auth.user.id, row);
  }

  private bulkChange(input: BulkAction, row: UserRow): Partial<UserRow> | null {
    switch (input.action) {
      case "set_role":
        return row.roleKey === input.role ? null : { roleKey: input.role! };
      case "suspend":
        return row.status === "active" ? { status: "suspended" } : null;
      case "activate":
        return row.status === "suspended" ? { status: "active" } : null;
      case "delete":
        return row.status === "deleted" ? null : { status: "deleted", deletedAt: new Date() };
    }
  }

  /** Writes a change, ends the sessions and tokens of a user who can no longer sign in, logs it. */
  private async applyChange(
    tx: Executor,
    row: UserRow,
    changes: Partial<UserRow>,
    action: "user.updated" | "user.deleted" = "user.updated",
  ): Promise<UserRow> {
    const [updated] = await tx.update(users).set(changes).where(eq(users.id, row.id)).returning();
    if (changes.status && changes.status !== "active") {
      await this.auth.revokeSessions(row.id, tx);
      await this.tokens.revokeAll(row.id, tx);
    }
    await this.audit.record(
      {
        action,
        resourceType: "user",
        resourceId: row.id,
        resourceLabel: row.email,
        before: auditUser(row),
        after: auditUser(updated!),
      },
      tx,
    );
    return updated!;
  }

  private async row(id: string): Promise<UserRow> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id));
    if (!row) throw new NotFoundException("User not found.");
    return row;
  }

  private assertCanManage(auth: AuthContext, row: UserRow): void {
    if (row.id === auth.user.id)
      throw new ForbiddenException("Change your own account in Account settings.");
    if (!canManageUser(actorOf(auth), { id: row.id, roleKey: row.roleKey })) {
      throw new ForbiddenException("Only a SuperAdmin can change a SuperAdmin.");
    }
  }

  private async grantableRole(auth: AuthContext, key: string) {
    const [role] = await this.db.select().from(roles).where(eq(roles.key, key));
    if (!role) throw new BadRequestException(`No role "${key}".`);
    if (!canGrantRole(actorOf(auth), role.key, role.permissions)) {
      throw new ForbiddenException(`You cannot give the role "${role.name}".`);
    }
    return role;
  }
}
