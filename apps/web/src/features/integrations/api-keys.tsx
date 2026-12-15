import {
  type AccessToken,
  accessTokenListSchema,
  accessTokenUseListSchema,
  type CreateAccessToken,
  createdAccessTokenSchema,
  type Me,
  type Permission,
  permissionLabels,
} from "@umd/schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Copy, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { copy, fieldError, formatWhen, formValue } from "@/features/account/helpers";
import { ConfirmDialog } from "@/features/users/user-dialogs";
import { api, apiGet, apiSend } from "@/lib/api";

const EXPIRY_OPTIONS = [
  { value: "30", label: "30 days" },
  { value: "7", label: "7 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "never", label: "Never" },
] as const;

function NewTokenDialog({ held, onClose }: { held: Permission[]; onClose: () => void }) {
  const client = useQueryClient();
  const [scopes, setScopes] = useState<Permission[]>(
    held.includes("users:read") ? ["users:read"] : [],
  );
  const create = useMutation({
    mutationFn: (body: CreateAccessToken) =>
      api("/account/tokens", createdAccessTokenSchema, { method: "POST", body }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["account", "tokens"] }),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={create.data ? "Your new token" : "New access token"}
      description={
        create.data
          ? undefined
          : "For scripts and other apps: send it as a Bearer token. It can do only what its scopes allow."
      }
    >
      {create.data ? (
        <div className="flex flex-col gap-3">
          <Alert tone="warning">Copy the token now. It is shown only once.</Alert>
          <code className="rounded-lg border bg-muted/40 p-3 text-sm break-all">
            {create.data.secret}
          </code>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => void copy(create.data.secret)}>
              <Copy aria-hidden /> Copy
            </Button>
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const expiry = formValue(event, "expires");
            create.mutate({
              name: formValue(event, "name"),
              scopes,
              expiresInDays: expiry === "never" ? null : (Number(expiry) as 7 | 30 | 90 | 365),
            });
          }}
        >
          {create.error && !fieldError(create.error, "name") && (
            <Alert tone="error">{create.error.message}</Alert>
          )}
          <Field
            id="token-name"
            label="Name"
            hint="What it is for, e.g. Nightly export."
            error={fieldError(create.error, "name")}
          >
            {(aria) => <Input {...aria} name="name" required maxLength={60} />}
          </Field>
          <Field id="token-expires" label="Expires after">
            {(aria) => (
              <Select {...aria} name="expires" defaultValue="30">
                {EXPIRY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Scopes</legend>
            {held.map((permission) => (
              <label key={permission} className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={scopes.includes(permission)}
                  onChange={(event) =>
                    setScopes(
                      event.target.checked
                        ? [...scopes, permission]
                        : scopes.filter((item) => item !== permission),
                    )
                  }
                />
                <span>
                  <code className="text-xs">{permission}</code>
                  <span className="block text-muted-foreground">
                    {permissionLabels[permission]}
                  </span>
                </span>
              </label>
            ))}
            {fieldError(create.error, "scopes") && (
              <p className="text-xs text-destructive">{fieldError(create.error, "scopes")}</p>
            )}
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || scopes.length === 0}>
              Create token
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** The key's usage log: the last 100 requests made with it. */
function UsageDialog({ token, onClose }: { token: AccessToken; onClose: () => void }) {
  const uses = useQuery({
    queryKey: ["account", "tokens", token.id, "uses"],
    queryFn: () => apiGet(`/account/tokens/${token.id}/uses`, accessTokenUseListSchema),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Usage of ${token.name}`}
      description="The last 100 requests made with this key, newest first. Kept for 90 days."
      className="max-w-2xl"
    >
      {uses.isError && <Alert tone="error">{uses.error.message}</Alert>}
      {uses.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">This key has not been used yet.</p>
      )}
      {uses.data && uses.data.length > 0 && (
        <div className="relative overflow-x-auto" role="region" aria-label="Requests" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Requests made with {token.name}</caption>
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">
                  When
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Request
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Status
                </th>
                <th scope="col" className="py-2 font-medium">
                  IP
                </th>
              </tr>
            </thead>
            <tbody>
              {uses.data.map((use) => (
                <tr key={use.id} className="border-t">
                  <td className="py-2 pr-3 whitespace-nowrap">{formatWhen(use.createdAt)}</td>
                  <td className="py-2 pr-3 font-mono text-xs">
                    {use.method} {use.path}
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={use.status < 400 ? "success" : "danger"}>{use.status}</Badge>
                  </td>
                  <td className="py-2 font-mono text-xs">{use.ip ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
}

function expiryTone(token: AccessToken): "neutral" | "warning" | "danger" {
  if (!token.expiresAt) return "warning";
  const days = (new Date(token.expiresAt).getTime() - Date.now()) / 86_400_000;
  return days < 7 ? "danger" : "neutral";
}

export function TokensCard({ me }: { me: Me }) {
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AccessToken | null>(null);
  const [inspecting, setInspecting] = useState<AccessToken | null>(null);
  const tokens = useQuery({
    queryKey: ["account", "tokens"],
    queryFn: () => apiGet("/account/tokens", accessTokenListSchema),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiSend(`/account/tokens/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleting(null);
      toast("Token deleted. Apps using it stop working.");
      void client.invalidateQueries({ queryKey: ["account", "tokens"] });
    },
  });
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle>API keys</CardTitle>
          <CardDescription>
            Personal access tokens: let scripts use the API as you, with only the scopes you pick,
            until they expire. Every request is logged.
          </CardDescription>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New key
        </Button>
      </CardHeader>
      <CardContent>
        {tokens.isError && <Alert tone="error">{tokens.error.message}</Alert>}
        {tokens.data?.length === 0 && <p className="text-sm text-muted-foreground">No keys yet.</p>}
        <ul className="flex flex-col divide-y">
          {tokens.data?.map((token) => (
            <li key={token.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {token.name}
                  <code className="text-xs text-muted-foreground">{token.prefix}…</code>
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {token.scopes.map((scope) => (
                    <Badge key={scope} tone="accent">
                      {scope}
                    </Badge>
                  ))}
                  <Badge tone={expiryTone(token)}>
                    {token.expiresAt ? `Expires ${formatWhen(token.expiresAt)}` : "Never expires"}
                  </Badge>
                  <span>
                    Last used {formatWhen(token.lastUsedAt)} · {token.uses30Days} request
                    {token.uses30Days === 1 ? "" : "s"} in 30 days
                  </span>
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setInspecting(token)}>
                <Activity aria-hidden /> Usage
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete ${token.name}`}
                onClick={() => setDeleting(token)}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
      {inspecting && <UsageDialog token={inspecting} onClose={() => setInspecting(null)} />}
      {creating && <NewTokenDialog held={me.permissions} onClose={() => setCreating(false)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          description="Apps using this token stop working at once."
          action="Delete token"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
    </Card>
  );
}
