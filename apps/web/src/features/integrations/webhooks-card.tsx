import {
  type Webhook,
  type WebhookDelivery,
  webhookDeliveryListSchema,
  webhookDeliverySchema,
  webhookEvents,
  webhookListSchema,
  webhookSchema,
  webhookSecretSchema,
} from "@umd/schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, History, Plus, RefreshCw, Send, Trash2, Webhook as WebhookIcon } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { copy, fieldError, formatWhen, formValue } from "@/features/account/helpers";
import { ConfirmDialog } from "@/features/users/user-dialogs";
import { api, apiGet, apiSend } from "@/lib/api";

const statusTone = { pending: "warning", succeeded: "success", failed: "danger" } as const;

function SecretView({ secret, onDone }: { secret: string; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="warning">
        Copy the signing secret now. It is shown only once. Check the{" "}
        <code className="text-xs">X-UMD-Signature</code> header with it.
      </Alert>
      <code className="rounded-lg border bg-muted/40 p-3 text-sm break-all">{secret}</code>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => void copy(secret)}>
          <Copy aria-hidden /> Copy
        </Button>
        <Button onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}

function WebhookDialog({ webhook, onClose }: { webhook: Webhook | null; onClose: () => void }) {
  const client = useQueryClient();
  const [events, setEvents] = useState<string[]>(
    webhook?.events ?? ["user.created", "user.updated"],
  );
  const save = useMutation({
    mutationFn: async (body: { url: string; description: string; events: string[] }) =>
      webhook
        ? {
            webhook: await api(`/webhooks/${webhook.id}`, webhookSchema, { method: "PATCH", body }),
          }
        : api("/webhooks", webhookSecretSchema, { method: "POST", body }),
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: ["webhooks"] });
      if (!("secret" in result)) {
        toast("Webhook saved.");
        onClose();
      }
    },
  });
  const secret = save.data && "secret" in save.data ? save.data.secret : null;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={secret ? "Your signing secret" : webhook ? "Edit webhook" : "New webhook"}
      description={
        secret
          ? undefined
          : "A signed POST with the audit entry of each chosen event, retried for about 14 hours."
      }
    >
      {secret ? (
        <SecretView secret={secret} onDone={onClose} />
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate({
              url: formValue(event, "url"),
              description: formValue(event, "description"),
              events,
            });
          }}
        >
          {save.error && !fieldError(save.error, "url") && (
            <Alert tone="error">{save.error.message}</Alert>
          )}
          <Field id="webhook-url" label="Payload URL" error={fieldError(save.error, "url")}>
            {(aria) => (
              <Input
                {...aria}
                name="url"
                type="url"
                required
                placeholder="https://example.com/hooks/users"
                defaultValue={webhook?.url}
              />
            )}
          </Field>
          <Field id="webhook-description" label="Description">
            {(aria) => (
              <Input
                {...aria}
                name="description"
                maxLength={200}
                defaultValue={webhook?.description}
              />
            )}
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Events</legend>
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {webhookEvents.map((name) => (
                <label key={name} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={events.includes(name)}
                    onChange={(event) =>
                      setEvents(
                        event.target.checked
                          ? [...events, name]
                          : events.filter((item) => item !== name),
                      )
                    }
                  />
                  <code className="text-xs">{name}</code>
                </label>
              ))}
            </div>
            {fieldError(save.error, "events") && (
              <p className="text-xs text-destructive">{fieldError(save.error, "events")}</p>
            )}
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || events.length === 0}>
              Save
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function DeliveriesDialog({ webhook, onClose }: { webhook: Webhook; onClose: () => void }) {
  const client = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const key = ["webhooks", webhook.id, "deliveries"];
  const deliveries = useQuery({
    queryKey: key,
    queryFn: () => apiGet(`/webhooks/${webhook.id}/deliveries`, webhookDeliveryListSchema),
    refetchInterval: 10_000,
  });
  const redeliver = useMutation({
    mutationFn: (delivery: WebhookDelivery) =>
      api(`/webhooks/${webhook.id}/deliveries/${delivery.id}/redeliver`, webhookDeliverySchema, {
        method: "POST",
      }),
    onSuccess: (result) => {
      toast(result.status === "succeeded" ? "Delivered again." : "Sent again; it failed.");
      void client.invalidateQueries({ queryKey: ["webhooks"] });
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title="Deliveries"
      description={`The last 100 deliveries to ${webhook.url}, newest first. Kept for 90 days.`}
      className="max-w-3xl"
    >
      {deliveries.isError && <Alert tone="error">{deliveries.error.message}</Alert>}
      {deliveries.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing sent yet. Use Send test.</p>
      )}
      <ul className="flex flex-col divide-y rounded-lg border">
        {deliveries.data?.map((delivery) => (
          <li key={delivery.id} className="flex flex-col gap-2 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={statusTone[delivery.status]}>{delivery.status}</Badge>
              <code className="text-xs">{delivery.event}</code>
              <span className="text-xs text-muted-foreground">
                {formatWhen(delivery.createdAt)} · attempt {delivery.attempts}
                {delivery.responseStatus !== null && ` · HTTP ${delivery.responseStatus}`}
                {delivery.durationMs !== null && ` · ${delivery.durationMs} ms`}
                {delivery.nextAttemptAt && ` · next try ${formatWhen(delivery.nextAttemptAt)}`}
              </span>
              <span className="ml-auto flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-expanded={open === delivery.id}
                  onClick={() => setOpen(open === delivery.id ? null : delivery.id)}
                >
                  {open === delivery.id ? "Hide" : "Details"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={redeliver.isPending}
                  onClick={() => redeliver.mutate(delivery)}
                >
                  <RefreshCw aria-hidden /> Redeliver
                </Button>
              </span>
            </div>
            {open === delivery.id && (
              <div className="flex flex-col gap-2 text-xs">
                {delivery.error && <p className="text-destructive">{delivery.error}</p>}
                <pre className="max-h-60 overflow-auto rounded-md bg-muted/50 p-2 font-mono">
                  {JSON.stringify(delivery.payload, null, 2)}
                </pre>
                {delivery.responseBody && (
                  <pre className="max-h-32 overflow-auto rounded-md bg-muted/50 p-2 font-mono">
                    {delivery.responseBody}
                  </pre>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** Webhooks: user, role and token events pushed to other systems, signed with HMAC-SHA256. */
export function WebhooksCard() {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Webhook | "new" | null>(null);
  const [inspecting, setInspecting] = useState<Webhook | null>(null);
  const [removing, setRemoving] = useState<Webhook | null>(null);
  const [rotated, setRotated] = useState<string | null>(null);
  const webhooks = useQuery({
    queryKey: ["webhooks"],
    queryFn: () => apiGet("/webhooks", webhookListSchema),
  });
  const refresh = () => void client.invalidateQueries({ queryKey: ["webhooks"] });
  const test = useMutation({
    mutationFn: (id: string) =>
      api(`/webhooks/${id}/test`, webhookDeliverySchema, { method: "POST" }),
    onSuccess: (delivery) => {
      toast(
        delivery.status === "succeeded"
          ? `Test delivered (HTTP ${delivery.responseStatus}).`
          : `Test failed: ${delivery.error ?? "no answer"}`,
        delivery.status === "succeeded" ? "success" : "error",
      );
      refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (webhook: Webhook) =>
      api(`/webhooks/${webhook.id}`, webhookSchema, {
        method: "PATCH",
        body: { active: !webhook.active },
      }),
    onSuccess: refresh,
  });
  const rotate = useMutation({
    mutationFn: (id: string) =>
      api(`/webhooks/${id}/rotate-secret`, webhookSecretSchema, { method: "POST" }),
    onSuccess: (result) => setRotated(result.secret),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiSend(`/webhooks/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setRemoving(null);
      toast("Webhook deleted.");
      refresh();
    },
  });
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Webhooks</CardTitle>
          <CardDescription>
            Push user, role and key changes to other systems. Each POST is signed with HMAC-SHA256
            and retried with backoff (6 attempts); every attempt is logged.
          </CardDescription>
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden /> New webhook
        </Button>
      </CardHeader>
      <CardContent>
        {webhooks.isError && <Alert tone="error">{webhooks.error.message}</Alert>}
        {webhooks.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">No webhooks yet.</p>
        )}
        <ul className="flex flex-col divide-y">
          {webhooks.data?.map((webhook) => (
            <li key={webhook.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <WebhookIcon className="size-4 text-primary" aria-hidden />
                <span className="min-w-0 truncate font-mono text-sm">{webhook.url}</span>
                <Badge tone={webhook.active ? "success" : "neutral"}>
                  {webhook.active ? "Active" : "Paused"}
                </Badge>
                {webhook.lastDelivery && (
                  <Badge tone={statusTone[webhook.lastDelivery.status]}>
                    Last: {webhook.lastDelivery.status}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {webhook.description && `${webhook.description} · `}
                {webhook.events.length} event{webhook.events.length === 1 ? "" : "s"} · secret{" "}
                <code>{webhook.secretPrefix}…</code>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={test.isPending}
                  onClick={() => test.mutate(webhook.id)}
                >
                  <Send aria-hidden /> Send test
                </Button>
                <Button size="sm" variant="outline" onClick={() => setInspecting(webhook)}>
                  <History aria-hidden /> Deliveries
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(webhook)}>
                  Edit
                </Button>
                <Button size="sm" variant="outline" onClick={() => toggle.mutate(webhook)}>
                  {webhook.active ? "Pause" : "Resume"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => rotate.mutate(webhook.id)}>
                  New secret
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete the webhook to ${webhook.url}`}
                  onClick={() => setRemoving(webhook)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
      {editing && (
        <WebhookDialog
          webhook={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {inspecting && <DeliveriesDialog webhook={inspecting} onClose={() => setInspecting(null)} />}
      {rotated && (
        <Dialog open onOpenChange={(open) => !open && setRotated(null)} title="New signing secret">
          <SecretView secret={rotated} onDone={() => setRotated(null)} />
        </Dialog>
      )}
      {removing && (
        <ConfirmDialog
          title="Delete this webhook?"
          description={`Nothing more is sent to ${removing.url}; its delivery log goes too.`}
          action="Delete webhook"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(removing.id)}
          onClose={() => setRemoving(null)}
        />
      )}
    </Card>
  );
}
