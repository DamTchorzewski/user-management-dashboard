import { Inject, Injectable } from "@nestjs/common";
import { type AuditEntry, type AuditPage, diffRecords, type ListAuditQuery } from "@umd/schemas";
import { aliasedTable, and, asc, count, desc, eq, gte, ilike, lt, or, type SQL } from "drizzle-orm";
import { DATABASE, type Database } from "../db/database.js";
import { auditLogs, type AuditRow, users } from "../db/schema.js";
import { likePattern } from "../users/users.service.js";

const actors = aliasedTable(users, "actors");
const impersonators = aliasedTable(users, "impersonators");

type Person = { id: string; name: string; email: string } | null;

function toEntry(row: AuditRow, actor: Person, impersonator: Person): AuditEntry {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    action: row.action as AuditEntry["action"],
    actor,
    impersonator,
    resourceType: row.resourceType as AuditEntry["resourceType"],
    resourceId: row.resourceId,
    resourceLabel: row.resourceLabel,
    ip: row.ip,
    userAgent: row.userAgent,
    before: row.before ?? null,
    after: row.after ?? null,
    diff: diffRecords(row.before ?? null, row.after ?? null),
  };
}

/** Reads the append-only audit log, with filters and paging. */
@Injectable()
export class AuditLogService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(query: ListAuditQuery): Promise<AuditPage> {
    const where: SQL[] = [];
    if (query.action) where.push(eq(auditLogs.action, query.action));
    if (query.actorId) where.push(eq(auditLogs.actorId, query.actorId));
    if (query.resourceType) where.push(eq(auditLogs.resourceType, query.resourceType));
    if (query.resourceId) where.push(eq(auditLogs.resourceId, query.resourceId));
    if (query.from) where.push(gte(auditLogs.createdAt, new Date(`${query.from}T00:00:00Z`)));
    if (query.to) {
      const next = new Date(`${query.to}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      where.push(lt(auditLogs.createdAt, next));
    }
    if (query.search) {
      const pattern = likePattern(query.search);
      where.push(
        or(
          ilike(auditLogs.resourceLabel, pattern),
          ilike(actors.email, pattern),
          ilike(actors.name, pattern),
        )!,
      );
    }
    const condition = and(...where);
    const orderBy = query.sort.map(({ field, order }) => {
      const column = field === "action" ? auditLogs.action : auditLogs.createdAt;
      return order === "asc" ? asc(column) : desc(column);
    });
    const person = (table: typeof actors) => ({
      id: table.id,
      name: table.name,
      email: table.email,
    });
    const [rows, [{ total } = { total: 0 }]] = await Promise.all([
      this.db
        .select({ entry: auditLogs, actor: person(actors), impersonator: person(impersonators) })
        .from(auditLogs)
        .leftJoin(actors, eq(auditLogs.actorId, actors.id))
        .leftJoin(impersonators, eq(auditLogs.impersonatorId, impersonators.id))
        .where(condition)
        .orderBy(...orderBy, desc(auditLogs.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db
        .select({ total: count() })
        .from(auditLogs)
        .leftJoin(actors, eq(auditLogs.actorId, actors.id))
        .where(condition),
    ]);
    return {
      items: rows.map(({ entry, actor, impersonator }) =>
        toEntry(entry, actor?.id ? actor : null, impersonator?.id ? impersonator : null),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
