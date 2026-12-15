import { webhookEvents } from "@umd/schemas";
import { and, arrayContains, eq } from "drizzle-orm";
import { type Executor } from "../db/database.js";
import { webhookDeliveries, webhooks } from "../db/schema.js";

const subscribable = new Set<string>(webhookEvents);

/** What a receiver gets: the audit entry of the change, without the request's IP and User-Agent. */
export interface WebhookPayload extends Record<string, unknown> {
  id: string;
  event: string;
  createdAt: string;
  actor: { id: string } | null;
  impersonator: { id: string } | null;
  resource: { type: string; id: string | null; label: string | null };
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/**
 * Queues one delivery per active webhook subscribed to the event, in the transaction of the change (an outbox): a
 * rolled-back change sends nothing, a committed one is sent even if the process stops right after.
 */
export async function enqueueWebhookDeliveries(
  executor: Executor,
  payload: WebhookPayload,
): Promise<void> {
  if (!subscribable.has(payload.event)) return;
  const targets = await executor
    .select({ id: webhooks.id })
    .from(webhooks)
    .where(and(eq(webhooks.active, true), arrayContains(webhooks.events, [payload.event])));
  if (targets.length === 0) return;
  await executor
    .insert(webhookDeliveries)
    .values(targets.map((target) => ({ webhookId: target.id, event: payload.event, payload })));
}
