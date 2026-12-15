import { Inject, Injectable } from "@nestjs/common";
import { type AuditAction, auditResourceTypes } from "@umd/schemas";
import { requestContext } from "../common/request-context.js";
import { DATABASE, type Database, type Executor } from "../db/database.js";
import { auditLogs } from "../db/schema.js";
import { enqueueWebhookDeliveries } from "../webhooks/webhook-outbox.js";

/** Fields never written to the log, whatever a caller passes (ADR 0006). */
const SECRET_FIELDS = new Set([
  "passwordHash",
  "totpSecret",
  "tokenHash",
  "codeHash",
  "password",
  "secret",
  "publicKey",
]);

function clean(record: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!record) return null;
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key]) => !SECRET_FIELDS.has(key))
      .map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]),
  );
}

export interface AuditInput {
  action: AuditAction;
  resourceType: (typeof auditResourceTypes)[number];
  resourceId?: string | null;
  resourceLabel?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  /** Overrides the signed-in actor (sign-in events, where no one is signed in yet). */
  actorId?: string | null;
}

/**
 * Writes the audit log. Called inside the transaction of the change (pass `tx`), so a rolled-back change leaves no
 * row; the actor, impersonator, IP and User-Agent come from the request context.
 */
@Injectable()
export class AuditService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async record(input: AuditInput, executor: Executor = this.db): Promise<void> {
    const context = requestContext();
    const [row] = await executor
      .insert(auditLogs)
      .values({
        action: input.action,
        actorId: input.actorId !== undefined ? input.actorId : (context.auth?.user.id ?? null),
        impersonatorId: context.auth?.impersonatorId ?? null,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        resourceLabel: input.resourceLabel ?? null,
        ip: context.ip || null,
        userAgent: context.userAgent || null,
        before: clean(input.before),
        after: clean(input.after),
      })
      .returning();
    // Webhooks get the same event in the same transaction (outbox, ADR 0006).
    await enqueueWebhookDeliveries(executor, {
      id: row!.id,
      event: row!.action,
      createdAt: row!.createdAt.toISOString(),
      actor: row!.actorId ? { id: row!.actorId } : null,
      impersonator: row!.impersonatorId ? { id: row!.impersonatorId } : null,
      resource: { type: row!.resourceType, id: row!.resourceId, label: row!.resourceLabel },
      before: row!.before ?? null,
      after: row!.after ?? null,
    });
  }
}
