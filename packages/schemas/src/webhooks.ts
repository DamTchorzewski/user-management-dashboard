import { z } from "zod";
import { auditActions, jsonObjectSchema } from "./audit";
import { isoDateTimeSchema } from "./common";

/** Audit actions a webhook can subscribe to: changes of users, roles and tokens. */
export const webhookEvents = auditActions.filter((action) =>
  /^(user|role|token)\./.test(action),
) as unknown as readonly [string, ...string[]];

export const webhookEventSchema = z
  .enum(webhookEvents as [string, ...string[]])
  .meta({ id: "WebhookEvent" });

/** Retries after a failed delivery, in seconds: 6 attempts in about 14 hours. */
export const WEBHOOK_RETRY_DELAYS = [60, 300, 1_800, 7_200, 43_200] as const;

export const webhookUrlSchema = z
  .string()
  .trim()
  .max(500)
  .pipe(z.url({ protocol: /^https?$/, message: "Enter an http:// or https:// address." }));

export const webhookDeliveryStatuses = ["pending", "succeeded", "failed"] as const;

export const webhookSchema = z
  .object({
    id: z.uuid(),
    url: z.string(),
    description: z.string(),
    events: z.array(webhookEventSchema),
    active: z.boolean(),
    secretPrefix: z.string().describe("The first characters of the signing secret."),
    createdAt: isoDateTimeSchema,
    lastDelivery: z
      .object({ status: z.enum(webhookDeliveryStatuses), createdAt: isoDateTimeSchema })
      .nullable(),
  })
  .meta({ id: "Webhook" });

export type Webhook = z.infer<typeof webhookSchema>;

export const webhookListSchema = z.array(webhookSchema).meta({ id: "WebhookList" });

export const createWebhookSchema = z
  .object({
    url: webhookUrlSchema,
    description: z.string().trim().max(200).default(""),
    events: z.array(webhookEventSchema).min(1, { message: "Pick at least one event." }),
    active: z.boolean().default(true),
  })
  .meta({ id: "CreateWebhook" });

export type CreateWebhook = z.infer<typeof createWebhookSchema>;

export const updateWebhookSchema = z
  .object({
    url: webhookUrlSchema,
    description: z.string().trim().max(200),
    events: z.array(webhookEventSchema).min(1, { message: "Pick at least one event." }),
    active: z.boolean(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Change at least one field." })
  .meta({ id: "UpdateWebhook" });

export type UpdateWebhook = z.infer<typeof updateWebhookSchema>;

export const webhookSecretSchema = z
  .object({ webhook: webhookSchema, secret: z.string().describe("Shown once: whsec_...") })
  .meta({ id: "WebhookSecret" });

export type WebhookSecret = z.infer<typeof webhookSecretSchema>;

export const webhookDeliverySchema = z
  .object({
    id: z.uuid(),
    event: z.string(),
    status: z.enum(webhookDeliveryStatuses),
    attempts: z.number().int(),
    responseStatus: z.number().int().nullable(),
    responseBody: z.string().nullable().describe("The first 1,000 characters."),
    error: z.string().nullable(),
    durationMs: z.number().int().nullable(),
    payload: jsonObjectSchema,
    createdAt: isoDateTimeSchema,
    nextAttemptAt: isoDateTimeSchema.nullable(),
    deliveredAt: isoDateTimeSchema.nullable(),
  })
  .meta({ id: "WebhookDelivery" });

export type WebhookDelivery = z.infer<typeof webhookDeliverySchema>;

export const webhookDeliveryListSchema = z
  .array(webhookDeliverySchema)
  .meta({ id: "WebhookDeliveryList" });
