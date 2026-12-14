import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  type CreateUser,
  type ListUsersQuery,
  type UpdateUser,
  type User,
  type UserPage,
} from "@umd/schemas";
import { and, asc, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../db/database.js";
import { users } from "../db/schema.js";
import { toUser } from "./users.mapper.js";

const sortColumns = {
  name: users.name,
  email: users.email,
  role: users.role,
  status: users.status,
  createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt,
} as const;

/** Escapes the LIKE wildcards so a search for `50%` finds the text, not everything. */
export function likePattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } }).cause ?? error;
  return (cause as { code?: string }).code === UNIQUE_VIOLATION;
}

@Injectable()
export class UsersService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(query: ListUsersQuery): Promise<UserPage> {
    const filters: SQL[] = [];
    if (query.search) {
      const pattern = likePattern(query.search);
      filters.push(or(ilike(users.name, pattern), ilike(users.email, pattern))!);
    }
    if (query.role) filters.push(eq(users.role, query.role));
    if (query.status) filters.push(eq(users.status, query.status));
    const where = filters.length > 0 ? and(...filters) : undefined;

    const column = sortColumns[query.sort];
    const direction = query.order === "asc" ? asc : desc;
    // Nulls (never signed in) last in both directions; the id keeps the order stable between pages.
    const orderBy =
      query.sort === "lastLoginAt"
        ? [sql`${column} ${sql.raw(query.order)} nulls last`, asc(users.id)]
        : [direction(column), asc(users.id)];

    const [rows, [{ total } = { total: 0 }]] = await Promise.all([
      this.db
        .select()
        .from(users)
        .where(where)
        .orderBy(...orderBy)
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(users).where(where),
    ]);
    return { items: rows.map(toUser), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string): Promise<User> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id));
    if (!row) throw new NotFoundException("User not found.");
    return toUser(row);
  }

  async create(input: CreateUser): Promise<User> {
    try {
      const [row] = await this.db.insert(users).values(input).returning();
      return toUser(row!);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("A user with this e-mail exists.");
      throw error;
    }
  }

  async update(id: string, input: UpdateUser): Promise<User> {
    const [row] = await this.db.update(users).set(input).where(eq(users.id, id)).returning();
    if (!row) throw new NotFoundException("User not found.");
    return toUser(row);
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    if (deleted.length === 0) throw new NotFoundException("User not found.");
  }
}
