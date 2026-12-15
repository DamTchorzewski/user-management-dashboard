import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { type Passkey, passkeyListSchema, passkeyOptionsSchema, passkeySchema } from "@umd/schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fingerprint, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { fieldError, formatWhen, formValue } from "@/features/account/helpers";
import { updateMe } from "@/features/auth/session";
import { ConfirmDialog } from "@/features/users/user-dialogs";
import { api, apiGet, apiSend } from "@/lib/api";
import { meSchema } from "@umd/schemas";

/** The browser's answer when the person closes the prompt: not an error worth a red box. */
function cancelled(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError")
  );
}

async function refreshMe(): Promise<void> {
  updateMe(await apiGet("/auth/me", meSchema));
}

/** Registers a passkey: options from the API, the browser's prompt, then the answer back. */
async function registerPasskey(name: string): Promise<Passkey> {
  const { challenge, options } = await api("/account/passkeys/options", passkeyOptionsSchema, {
    method: "POST",
  });
  const response = await startRegistration({ optionsJSON: options as never });
  return api("/account/passkeys", passkeySchema, {
    method: "POST",
    body: { challenge, name, response },
  });
}

function NameDialog({
  title,
  initial,
  pending,
  error,
  onSave,
  onClose,
}: {
  title: string;
  initial: string;
  pending: boolean;
  error: unknown;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={title}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(formValue(event, "name"));
        }}
      >
        {error instanceof Error && !cancelled(error) && !fieldError(error, "name") && (
          <Alert tone="error">{error.message}</Alert>
        )}
        <Field
          id="passkey-name"
          label="Name"
          hint="Where it lives, e.g. Work laptop or Phone."
          error={fieldError(error, "name")}
        >
          {(aria) => <Input {...aria} name="name" required maxLength={60} defaultValue={initial} />}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Passkeys next to TOTP: sign in with the device's fingerprint, face or PIN, without a password. */
export function PasskeysCard() {
  const client = useQueryClient();
  const supported = browserSupportsWebAuthn();
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Passkey | null>(null);
  const [removing, setRemoving] = useState<Passkey | null>(null);
  const passkeys = useQuery({
    queryKey: ["account", "passkeys"],
    queryFn: () => apiGet("/account/passkeys", passkeyListSchema),
  });
  const done = (message: string) => {
    toast(message);
    void client.invalidateQueries({ queryKey: ["account", "passkeys"] });
    void refreshMe();
  };
  const add = useMutation({
    mutationFn: registerPasskey,
    onSuccess: (passkey) => {
      setAdding(false);
      done(`Passkey ${passkey.name} added.`);
    },
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      api(`/account/passkeys/${id}`, passkeySchema, { method: "PATCH", body: { name } }),
    onSuccess: () => {
      setRenaming(null);
      done("Passkey renamed.");
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiSend(`/account/passkeys/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setRemoving(null);
      done("Passkey removed.");
    },
  });
  const count = passkeys.data?.length ?? 0;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="flex items-center gap-2">
            Passkeys
            <Badge tone={count > 0 ? "success" : "neutral"}>
              {count > 0 ? `${count} registered` : "None"}
            </Badge>
          </CardTitle>
          <CardDescription>
            Sign in with your device&apos;s fingerprint, face or PIN instead of a password and code.
            A passkey cannot be phished: it only works on this site.
          </CardDescription>
        </div>
        <Button onClick={() => setAdding(true)} disabled={!supported}>
          <Plus aria-hidden /> Add a passkey
        </Button>
      </CardHeader>
      <CardContent>
        {!supported && (
          <Alert tone="warning">This browser does not support passkeys (WebAuthn).</Alert>
        )}
        {passkeys.isError && <Alert tone="error">{passkeys.error.message}</Alert>}
        {count === 0 && passkeys.isSuccess && (
          <p className="text-sm text-muted-foreground">No passkeys yet.</p>
        )}
        <ul className="flex flex-col divide-y">
          {passkeys.data?.map((passkey) => (
            <li key={passkey.id} className="flex flex-wrap items-center gap-3 py-3">
              <Fingerprint className="size-5 text-primary" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {passkey.name}
                  <Badge tone={passkey.backedUp ? "accent" : "neutral"}>
                    {passkey.backedUp ? "Synced" : "This device only"}
                  </Badge>
                </p>
                <p className="text-xs text-muted-foreground">
                  Added {formatWhen(passkey.createdAt)} · last used {formatWhen(passkey.lastUsedAt)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Rename ${passkey.name}`}
                onClick={() => setRenaming(passkey)}
              >
                <Pencil aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${passkey.name}`}
                onClick={() => setRemoving(passkey)}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
      {adding && (
        <NameDialog
          title="Add a passkey"
          initial=""
          pending={add.isPending}
          error={add.error}
          onSave={(name) => add.mutate(name)}
          onClose={() => (setAdding(false), add.reset())}
        />
      )}
      {renaming && (
        <NameDialog
          title={`Rename ${renaming.name}`}
          initial={renaming.name}
          pending={rename.isPending}
          error={rename.error}
          onSave={(name) => rename.mutate({ id: renaming.id, name })}
          onClose={() => (setRenaming(null), rename.reset())}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          description="You will not be able to sign in with it any more. Your password and 2FA stay."
          action="Remove passkey"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(removing.id)}
          onClose={() => setRemoving(null)}
        />
      )}
    </Card>
  );
}
