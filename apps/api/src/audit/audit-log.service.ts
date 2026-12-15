import { Inject, Injectable } from "@nestjs/common";
import {
  type AuditEntry,
  type AuditPage,
  diffRecords,
  type ExportAuditQuery,
  type ListAuditQuery,
} from "@umd/schemas";
import { aliasedTable, and, asc, count, desc, eq, gte, ilike, lt, or, type SQL } from "drizzle-orm";
import { AuditService } from "./audit.service.js";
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

const person = (table: typeof actors) => ({
  id: table.id,
  name: table.name,
  email: table.email,
});

type Filters = Omit<ExportAuditQuery, "format">;

function conditionOf(query: Filters): SQL | undefined {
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
  return and(...where);
}

function orderOf(query: Filters) {
  return [
    ...query.sort.map(({ field, order }) => {
      const column = field === "action" ? auditLogs.action : auditLogs.createdAt;
      return order === "asc" ? asc(column) : desc(column);
    }),
    desc(auditLogs.id),
  ];
}

/** Reads the append-only audit log, with filters and paging. */
@Injectable()
export class AuditLogService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  private rows(query: Filters, limit: number, offset: number) {
    return this.db
      .select({ entry: auditLogs, actor: person(actors), impersonator: person(impersonators) })
      .from(auditLogs)
      .leftJoin(actors, eq(auditLogs.actorId, actors.id))
      .leftJoin(impersonators, eq(auditLogs.impersonatorId, impersonators.id))
      .where(conditionOf(query))
      .orderBy(...orderOf(query))
      .limit(limit)
      .offset(offset)
      .then((rows) =>
        rows.map(({ entry, actor, impersonator }) =>
          toEntry(entry, actor?.id ? actor : null, impersonator?.id ? impersonator : null),
        ),
      );
  }

  async list(query: ListAuditQuery): Promise<AuditPage> {
    const [items, [{ total } = { total: 0 }]] = await Promise.all([
      this.rows(query, query.pageSize, (query.page - 1) * query.pageSize),
      this.db
        .select({ total: count() })
        .from(auditLogs)
        .leftJoin(actors, eq(auditLogs.actorId, actors.id))
        .where(conditionOf(query)),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  /** The filtered log in pages of 500, for the export. */
  async *exportRows(query: Filters): AsyncGenerator<AuditEntry[]> {
    for (let offset = 0; ; offset += 500) {
      const page = await this.rows(query, 500, offset);
      if (page.length > 0) yield page;
      if (page.length < 500) return;
    }
  }

  async recordExport(count: number, format: string): Promise<void> {
    await this.audit.record({
      action: "audit.exported",
      resourceType: "system",
      after: { count, format },
    });
  }
}
