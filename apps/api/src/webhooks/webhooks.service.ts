import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import {
  type CreateWebhook,
  type UpdateWebhook,
  type Webhook,
  WEBHOOK_RETRY_DELAYS,
  type WebhookDelivery,
  type WebhookSecret,
  PRODUCT_NAME,
} from "@umd/schemas";
import { and, desc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import { AuditService } from "../audit/audit.service.js";
import { AUTH_KEYS, type AuthKeys, decrypt, encrypt, randomToken } from "../auth/secrets.js";
import { appVersion } from "../config/version.js";
import { loadEnv } from "../config/env.js";
import { DATABASE, type Database } from "../db/database.js";
import {
  usedWebauthnChallenges,
  webhookDeliveries,
  type WebhookDeliveryRow,
  type WebhookRow,
  webhooks,
} from "../db/schema.js";
import { assertPublicHost, signatureHeader } from "./webhook-security.js";

/** Attempts in all: the first one and a retry after each delay. */
export const MAX_ATTEMPTS = WEBHOOK_RETRY_DELAYS.length + 1;
/** A receiver has this long to answer. */
const TIMEOUT_MS = 10_000;
/** Deliveries are kept this long. */
export const DELIVERY_DAYS = 90;
const DAY = 86_400_000;

function toWebhook(
  row: WebhookRow,
  last?: { status: WebhookDeliveryRow["status"]; createdAt: Date },
): Webhook {
  return {
    id: row.id,
    url: row.url,
    description: row.description,
    events: row.events,
    active: row.active,
    secretPrefix: row.secretPrefix,
    createdAt: row.createdAt.toISOString(),
    lastDelivery: last ? { status: last.status, createdAt: last.createdAt.toISOString() } : null,
  };
}

function toDelivery(row: WebhookDeliveryRow): WebhookDelivery {
  return {
    id: row.id,
    event: row.event,
    status: row.status,
    attempts: row.attempts,
    responseStatus: row.responseStatus,
    responseBody: row.responseBody,
    error: row.error,
    durationMs: row.durationMs,
    payload: row.payload,
    createdAt: row.createdAt.toISOString(),
    nextAttemptAt: row.status === "pending" ? (row.nextAttemptAt?.toISOString() ?? null) : null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  };
}

/** Webhooks: signed POSTs of user, role and token events, retried with backoff, every attempt logged. */
@Injectable()
export class WebhooksService {
  private readonly logger = new Logger("Webhooks");

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(AUTH_KEYS) private readonly keys: AuthKeys,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<Webhook[]> {
    const rows = await this.db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
    if (rows.length === 0) return [];
    const last = await this.db
      .selectDistinctOn([webhookDeliveries.webhookId], {
        webhookId: webhookDeliveries.webhookId,
        status: webhookDeliveries.status,
        createdAt: webhookDeliveries.createdAt,
      })
      .from(webhookDeliveries)
      .where(
        inArray(
          webhookDeliveries.webhookId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(webhookDeliveries.webhookId, desc(webhookDeliveries.createdAt));
    const byHook = new Map(last.map((row) => [row.webhookId, row]));
    return rows.map((row) => toWebhook(row, byHook.get(row.id)));
  }

  async create(userId: string, input: CreateWebhook): Promise<WebhookSecret> {
    const secret = `whsec_${randomToken(24)}`;
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(webhooks)
        .values({
          url: input.url,
          description: input.description,
          events: [...new Set(input.events)],
          active: input.active,
          secret: encrypt(this.keys.webhooks, secret),
          secretPrefix: secret.slice(0, 12),
          createdBy: userId,
        })
        .returning();
      const webhook = toWebhook(row!);
      await this.audit.record(
        {
          action: "webhook.created",
          resourceType: "webhook",
          resourceId: webhook.id,
          resourceLabel: webhook.url,
          after: { url: webhook.url, events: webhook.events, active: webhook.active },
        },
        tx,
      );
      return { webhook, secret };
    });
  }

  async update(id: string, input: UpdateWebhook): Promise<Webhook> {
    return this.db.transaction(async (tx) => {
      const before = await this.find(id, tx);
      const [row] = await tx
        .update(webhooks)
        .set({
          ...input,
          ...(input.events && { events: [...new Set(input.events)] }),
        })
        .where(eq(webhooks.id, id))
        .returning();
      await this.audit.record(
        {
          action: "webhook.updated",
          resourceType: "webhook",
          resourceId: id,
          resourceLabel: row!.url,
          before: {
            url: before.url,
            description: before.description,
            events: before.events,
            active: before.active,
          },
          after: {
            url: row!.url,
            description: row!.description,
            events: row!.events,
            active: row!.active,
          },
        },
        tx,
      );
      return toWebhook(row!);
    });
  }

  async rotateSecret(id: string): Promise<WebhookSecret> {
    const secret = `whsec_${randomToken(24)}`;
    return this.db.transaction(async (tx) => {
      await this.find(id, tx);
      const [row] = await tx
        .update(webhooks)
        .set({ secret: encrypt(this.keys.webhooks, secret), secretPrefix: secret.slice(0, 12) })
        .where(eq(webhooks.id, id))
        .returning();
      await this.audit.record(
        {
          action: "webhook.secret_rotated",
          resourceType: "webhook",
          resourceId: id,
          resourceLabel: row!.url,
        },
        tx,
      );
      return { webhook: toWebhook(row!), secret };
    });
  }

  async remove(id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.delete(webhooks).where(eq(webhooks.id, id)).returning();
      if (!row) throw new NotFoundException("Webhook not found.");
      await this.audit.record(
        {
          action: "webhook.deleted",
          resourceType: "webhook",
          resourceId: id,
          resourceLabel: row.url,
          before: { url: row.url, events: row.events, active: row.active },
        },
        tx,
      );
    });
  }

  async deliveries(id: string): Promise<WebhookDelivery[]> {
    await this.find(id);
    const rows = await this.db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.webhookId, id))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(100);
    return rows.map(toDelivery);
  }

  /** Sends a `ping` event now, active or not, and returns the logged delivery. */
  async test(id: string): Promise<WebhookDelivery> {
    await this.find(id);
    const [row] = await this.db
      .insert(webhookDeliveries)
      .values({
        webhookId: id,
        event: "ping",
        payload: {
          id: randomUUID(),
          event: "ping",
          createdAt: new Date().toISOString(),
          message: `A test event from ${PRODUCT_NAME}.`,
        },
        nextAttemptAt: null,
      })
      .returning();
    return toDelivery(await this.attempt(row!, { retry: false }));
  }

  /** Sends the payload of an earlier delivery again as a new delivery. */
  async redeliver(id: string, deliveryId: string): Promise<WebhookDelivery> {
    const [original] = await this.db
      .select()
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.webhookId, id)));
    if (!original) throw new NotFoundException("Delivery not found.");
    const [row] = await this.db
      .insert(webhookDeliveries)
      .values({
        webhookId: id,
        event: original.event,
        payload: original.payload,
        nextAttemptAt: null,
      })
      .returning();
    return toDelivery(await this.attempt(row!, { retry: false }));
  }

  /**
   * One round of the worker: claims due deliveries (`FOR UPDATE SKIP LOCKED`, so several instances never send the
   * same one twice), pushes their next attempt a minute ahead as a lease, then sends them.
   */
  async processDue(limit = 20, now = new Date()): Promise<number> {
    const claimed = await this.db.transaction(async (tx) => {
      const due = await tx
        .select({ id: webhookDeliveries.id })
        .from(webhookDeliveries)
        .where(
          and(eq(webhookDeliveries.status, "pending"), lte(webhookDeliveries.nextAttemptAt, now)),
        )
        .orderBy(webhookDeliveries.nextAttemptAt)
        .limit(limit)
        .for("update", { skipLocked: true });
      if (due.length === 0) return [];
      return tx
        .update(webhookDeliveries)
        .set({ nextAttemptAt: new Date(now.getTime() + 60_000) })
        .where(
          inArray(
            webhookDeliveries.id,
            due.map((row) => row.id),
          ),
        )
        .returning();
    });
    for (const row of claimed) await this.attempt(row, { retry: true });
    return claimed.length;
  }

  /** Drops deliveries older than DELIVERY_DAYS and answered WebAuthn challenges older than a day. */
  async prune(now = new Date()): Promise<void> {
    await this.db
      .delete(webhookDeliveries)
      .where(lt(webhookDeliveries.createdAt, new Date(now.getTime() - DELIVERY_DAYS * DAY)));
    await this.db
      .delete(usedWebauthnChallenges)
      .where(lt(usedWebauthnChallenges.usedAt, new Date(now.getTime() - DAY)));
  }

  private async attempt(
    row: WebhookDeliveryRow,
    options: { retry: boolean },
  ): Promise<WebhookDeliveryRow> {
    const [hook] = await this.db.select().from(webhooks).where(eq(webhooks.id, row.webhookId));
    if (!hook) return row;
    const attempts = row.attempts + 1;
    const body = JSON.stringify(row.payload);
    const started = Date.now();
    let responseStatus: number | null = null;
    let responseBody: string | null = null;
    let error: string | null = null;
    try {
      await assertPublicHost(hook.url, loadEnv().WEBHOOK_ALLOW_PRIVATE);
      const timestamp = Math.floor(Date.now() / 1000);
      const response = await fetch(hook.url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": `UserManagementDashboard-Webhook/${appVersion}`,
          "X-UMD-Event": row.event,
          "X-UMD-Delivery": row.id,
          "X-UMD-Signature": signatureHeader(
            decrypt(this.keys.webhooks, hook.secret),
            body,
            timestamp,
          ),
        },
        body,
      });
      responseStatus = response.status;
      responseBody = (await response.text().catch(() => "")).slice(0, 1000);
      if (!response.ok) error = `The receiver answered ${response.status}.`;
    } catch (caught) {
      error = caught instanceof Error ? caught.message.slice(0, 500) : "The request failed.";
    }
    const succeeded = error === null;
    const delay = WEBHOOK_RETRY_DELAYS[attempts - 1];
    const giveUp = !options.retry || attempts >= MAX_ATTEMPTS || delay === undefined;
    const [updated] = await this.db
      .update(webhookDeliveries)
      .set({
        attempts: sql`${webhookDeliveries.attempts} + 1`,
        status: succeeded ? "succeeded" : giveUp ? "failed" : "pending",
        nextAttemptAt: succeeded || giveUp ? null : new Date(Date.now() + delay! * 1000),
        responseStatus,
        responseBody,
        error,
        durationMs: Date.now() - started,
        deliveredAt: succeeded ? new Date() : null,
      })
      .where(eq(webhookDeliveries.id, row.id))
      .returning();
    if (!succeeded && giveUp && options.retry) {
      this.logger.warn(
        `Delivery ${row.id} to ${hook.url} failed after ${attempts} attempts: ${error}`,
      );
    }
    return updated ?? row;
  }

  private async find(
    id: string,
    executor: Pick<Database, "select"> = this.db,
  ): Promise<WebhookRow> {
    const [row] = await executor.select().from(webhooks).where(eq(webhooks.id, id));
    if (!row) throw new NotFoundException("Webhook not found.");
    return row;
  }
}
