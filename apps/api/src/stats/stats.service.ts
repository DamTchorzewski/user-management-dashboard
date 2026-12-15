import { Inject, Injectable } from "@nestjs/common";
import { type StatsOverview } from "@umd/schemas";
import { and, count, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../db/database.js";
import { auditLogs, loginAttempts, roles, users } from "../db/schema.js";

const DAY = 86_400_000;

/** The numbers of the dashboard, computed by a few grouped queries. */
@Injectable()
export class StatsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async overview(now = new Date()): Promise<StatsOverview> {
    const since30 = new Date(now.getTime() - 30 * DAY);
    const since60 = new Date(now.getTime() - 60 * DAY);
    const since24h = new Date(now.getTime() - DAY);
    const [
      statuses,
      [recentlyActive],
      [last30],
      [previous30],
      daily,
      roleSplit,
      [failed24h],
      recentFailed,
      [security],
      hourly,
    ] = await Promise.all([
      this.db.select({ status: users.status, total: count() }).from(users).groupBy(users.status),
      this.db
        .select({ total: count() })
        .from(users)
        .where(and(eq(users.status, "active"), gte(users.lastLoginAt, since30))),
      this.db.select({ total: count() }).from(users).where(gte(users.createdAt, since30)),
      this.db
        .select({ total: count() })
        .from(users)
        .where(and(gte(users.createdAt, since60), lt(users.createdAt, since30))),
      this.db
        .select({
          date: sql<string>`to_char(date_trunc('day', ${users.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
          total: count(),
        })
        .from(users)
        .where(gte(users.createdAt, since30))
        .groupBy(sql`1`),
      this.db
        .select({
          key: roles.key,
          name: roles.name,
          total: sql<number>`cast(count(${users.id}) as int)`,
        })
        .from(roles)
        .leftJoin(users, and(eq(users.roleKey, roles.key), ne(users.status, "deleted")))
        .groupBy(roles.key, roles.name)
        .orderBy(desc(sql`3`), roles.name),
      this.db
        .select({ total: count() })
        .from(loginAttempts)
        .where(and(eq(loginAttempts.success, false), gte(loginAttempts.createdAt, since24h))),
      this.db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.success, false))
        .orderBy(desc(loginAttempts.createdAt))
        .limit(8),
      this.db
        .select({
          active: count(),
          twoFactor: sql<number>`cast(count(*) filter (where ${users.totpEnabledAt} is not null) as int)`,
          passkey: sql<number>`cast(count(*) filter (where ${users.passkeyCount} > 0) as int)`,
          protected: sql<number>`cast(count(*) filter (where ${users.totpEnabledAt} is not null or ${users.passkeyCount} > 0) as int)`,
        })
        .from(users)
        .where(eq(users.status, "active")),
      this.db
        .select({
          hour: sql<string>`to_char(date_trunc('hour', ${auditLogs.createdAt} at time zone 'UTC'), 'YYYY-MM-DD"T"HH24')`,
          total: count(),
        })
        .from(auditLogs)
        .where(
          gte(
            auditLogs.createdAt,
            new Date(now.getTime() - 23 * 3_600_000 - (now.getTime() % 3_600_000)),
          ),
        )
        .groupBy(sql`1`),
    ]);
    const perHour = new Map(hourly.map((row) => [row.hour, row.total]));
    const currentHour = now.getTime() - (now.getTime() % 3_600_000);
    const hours = Array.from({ length: 24 }, (_, index) => {
      const start = new Date(currentHour - (23 - index) * 3_600_000);
      return {
        hour: start.toISOString(),
        count: perHour.get(start.toISOString().slice(0, 13)) ?? 0,
      };
    });
    const byStatus = Object.fromEntries(statuses.map((row) => [row.status, row.total]));
    const perDay = new Map(daily.map((row) => [row.date, row.total]));
    const days = Array.from({ length: 30 }, (_, index) => {
      const date = new Date(now.getTime() - (29 - index) * DAY).toISOString().slice(0, 10);
      return { date, count: perDay.get(date) ?? 0 };
    });
    return {
      users: {
        total: (byStatus.active ?? 0) + (byStatus.invited ?? 0) + (byStatus.suspended ?? 0),
        active: byStatus.active ?? 0,
        invited: byStatus.invited ?? 0,
        suspended: byStatus.suspended ?? 0,
        activeLast30Days: recentlyActive?.total ?? 0,
      },
      signups: {
        last30Days: last30?.total ?? 0,
        previous30Days: previous30?.total ?? 0,
        daily: days,
      },
      security: {
        activeUsers: security?.active ?? 0,
        twoFactorUsers: Number(security?.twoFactor ?? 0),
        passkeyUsers: Number(security?.passkey ?? 0),
        protectedUsers: Number(security?.protected ?? 0),
      },
      audit: {
        last24Hours: hours.reduce((total, hour) => total + hour.count, 0),
        hourly: hours,
      },
      roles: roleSplit.map((row) => ({ key: row.key, name: row.name, count: Number(row.total) })),
      failedLogins: {
        last24Hours: failed24h?.total ?? 0,
        recent: recentFailed.map((row) => ({
          email: row.email,
          ip: row.ip,
          reason: row.reason,
          createdAt: row.createdAt.toISOString(),
        })),
      },
    };
  }
}
