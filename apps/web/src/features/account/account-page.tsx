import {
  type AccessToken,
  accessTokenListSchema,
  type CreateAccessToken,
  createdAccessTokenSchema,
  type Me,
  meSchema,
  type Permission,
  permissionLabels,
  recoveryCodesSchema,
  sessionListSchema,
  twoFactorSetupSchema,
} from "@umd/schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, LogOut, MonitorSmartphone, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { PasswordMeter } from "@/components/password-meter";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "@/components/ui/toast";
import { signOut, updateMe, useSession } from "@/features/auth/session";
import { ConfirmDialog } from "@/features/users/user-dialogs";
import { api, ApiError, apiGet, apiSend } from "@/lib/api";

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function formatWhen(value: string | null, empty = "Never"): string {
  return value ? dateTime.format(new Date(value)) : empty;
}

function fieldError(error: unknown, path: string): string | undefined {
  return error instanceof ApiError
    ? error.fieldErrors.find((item) => item.path === path)?.message
    : undefined;
}

function formValue(event: FormEvent<HTMLFormElement>, name: string): string {
  return String(new FormData(event.currentTarget).get(name) ?? "");
}

async function copy(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  toast("Copied to the clipboard.");
}

function ProfileCard({ me }: { me: Me }) {
  const save = useMutation({
    mutationFn: (name: string) =>
      api("/account/profile", meSchema, { method: "PATCH", body: { name } }),
    onSuccess: (next) => {
      updateMe(next);
      toast("Your name is saved.");
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          {me.user.email} · {me.roleName}. An administrator changes the e-mail and the role.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(formValue(event, "name"));
          }}
        >
          <Field
            id="profile-name"
            label="Name"
            error={fieldError(save.error, "name")}
            className="flex-1"
          >
            {(aria) => (
              <Input
                {...aria}
                name="name"
                defaultValue={me.user.name}
                autoComplete="name"
                required
                maxLength={100}
              />
            )}
          </Field>
          <Button type="submit" disabled={save.isPending}>
            Save
          </Button>
        </form>
        {save.error && !fieldError(save.error, "name") && (
          <Alert tone="error" className="mt-3">
            {save.error.message}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function PasswordCard({ me }: { me: Me }) {
  const [password, setPassword] = useState("");
  const change = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      apiSend("/account/password", { method: "POST", body }),
    onSuccess: () => {
      setPassword("");
      toast("Password changed. Your other devices are signed out.");
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>Changing it signs out every other device.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex max-w-md flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            change.mutate(
              { currentPassword: formValue(event, "currentPassword"), newPassword: password },
              { onSuccess: () => form.reset() },
            );
          }}
        >
          {change.error && !fieldError(change.error, "newPassword") && (
            <Alert tone="error">{change.error.message}</Alert>
          )}
          <Field
            id="current-password"
            label="Current password"
            error={fieldError(change.error, "currentPassword")}
          >
            {(aria) => (
              <Input
                {...aria}
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
              />
            )}
          </Field>
          <Field
            id="new-password"
            label="New password"
            error={fieldError(change.error, "newPassword")}
          >
            {(aria) => (
              <Input
                {...aria}
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </Field>
          <PasswordMeter password={password} email={me.user.email} name={me.user.name} />
          <Button type="submit" className="self-start" disabled={change.isPending}>
            Change password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="warning">
        Save these recovery codes somewhere safe. Each one signs you in once if you lose your phone.
        They are shown only now.
      </Alert>
      <ul
        className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 font-mono text-sm"
        aria-label="Recovery codes"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void copy(codes.join("\n"))}>
          <Copy aria-hidden /> Copy codes
        </Button>
        <Button type="button" onClick={onDone}>
          I saved them
        </Button>
      </div>
    </div>
  );
}

async function reloadMe(): Promise<void> {
  updateMe(await apiGet("/auth/me", meSchema));
}

function TwoFactorCard({ me }: { me: Me }) {
  const enabled = me.user.twoFactorEnabled;
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"idle" | "disable" | "regenerate">("idle");
  const setup = useMutation({
    mutationFn: () => api("/account/two-factor/setup", twoFactorSetupSchema, { method: "POST" }),
  });
  const confirm = useMutation({
    mutationFn: (code: string) =>
      api("/account/two-factor/confirm", recoveryCodesSchema, { method: "POST", body: { code } }),
    onSuccess: (result) => {
      setup.reset();
      setCodes(result.codes);
      void reloadMe();
    },
  });
  const disable = useMutation({
    mutationFn: (body: { password: string; code: string }) =>
      apiSend("/account/two-factor/disable", { method: "POST", body }),
    onSuccess: () => {
      setMode("idle");
      toast("Two-step sign-in is off.");
      void reloadMe();
    },
  });
  const regenerate = useMutation({
    mutationFn: (code: string) =>
      api("/account/two-factor/recovery-codes", recoveryCodesSchema, {
        method: "POST",
        body: { code },
      }),
    onSuccess: (result) => {
      setMode("idle");
      setCodes(result.codes);
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Two-step sign-in
          <Badge tone={enabled ? "success" : "neutral"}>{enabled ? "On" : "Off"}</Badge>
        </CardTitle>
        <CardDescription>
          A code from an authenticator app, asked after your password.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {codes ? (
          <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />
        ) : setup.data ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              confirm.mutate(formValue(event, "code"));
            }}
          >
            <p className="text-sm">
              Scan the code with your authenticator app, then type the six digits it shows.
            </p>
            <div className="flex flex-col items-start gap-3 sm:flex-row">
              <img
                src={setup.data.qrCode}
                alt="QR code for the authenticator app"
                className="size-44 rounded-lg border bg-white p-2"
              />
              <div className="flex flex-col gap-1 text-sm">
                <span className="text-muted-foreground">Cannot scan? Type this key:</span>
                <code className="break-all">{setup.data.secret}</code>
              </div>
            </div>
            {confirm.error && <Alert tone="error">{confirm.error.message}</Alert>}
            <Field id="totp-confirm" label="Code from the app">
              {(aria) => (
                <Input
                  {...aria}
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  className="max-w-40"
                />
              )}
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={confirm.isPending}>
                Turn on
              </Button>
              <Button type="button" variant="outline" onClick={() => setup.reset()}>
                Cancel
              </Button>
            </div>
          </form>
        ) : enabled ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setMode("regenerate")}>
              <KeyRound aria-hidden /> New recovery codes
            </Button>
            <Button variant="outline" onClick={() => setMode("disable")}>
              Turn off
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2">
            {setup.error && <Alert tone="error">{setup.error.message}</Alert>}
            <Button onClick={() => setup.mutate()} disabled={setup.isPending}>
              <ShieldCheck aria-hidden /> Set up
            </Button>
          </div>
        )}
      </CardContent>
      <Dialog
        open={mode === "disable"}
        onOpenChange={(open) => !open && setMode("idle")}
        title="Turn off two-step sign-in"
        description="Confirm with your password and a code from the app."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            disable.mutate({
              password: formValue(event, "password"),
              code: formValue(event, "code"),
            });
          }}
        >
          {disable.error && <Alert tone="error">{disable.error.message}</Alert>}
          <Field id="disable-password" label="Password">
            {(aria) => (
              <Input
                {...aria}
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            )}
          </Field>
          <Field id="disable-code" label="Code from the app">
            {(aria) => (
              <Input
                {...aria}
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                required
              />
            )}
          </Field>
          <Button type="submit" variant="destructive" disabled={disable.isPending}>
            Turn off
          </Button>
        </form>
      </Dialog>
      <Dialog
        open={mode === "regenerate"}
        onOpenChange={(open) => !open && setMode("idle")}
        title="New recovery codes"
        description="The old codes stop working. Confirm with a code from the app."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            regenerate.mutate(formValue(event, "code"));
          }}
        >
          {regenerate.error && <Alert tone="error">{regenerate.error.message}</Alert>}
          <Field id="regenerate-code" label="Code from the app">
            {(aria) => (
              <Input
                {...aria}
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                required
              />
            )}
          </Field>
          <Button type="submit" disabled={regenerate.isPending}>
            Make new codes
          </Button>
        </form>
      </Dialog>
    </Card>
  );
}

function SessionsCard() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [confirmAll, setConfirmAll] = useState(false);
  const sessions = useQuery({
    queryKey: ["account", "sessions"],
    queryFn: () => apiGet("/account/sessions", sessionListSchema),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiSend(`/account/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("That device is signed out.");
      void client.invalidateQueries({ queryKey: ["account", "sessions"] });
    },
  });
  const revokeAll = useMutation({
    mutationFn: () => apiSend("/account/sessions/revoke-all", { method: "POST" }),
    onSuccess: () => void signOut().then(() => navigate("/sign-in")),
  });
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Signed-in devices</CardTitle>
          <CardDescription>
            Every browser where you are signed in. Sign out the ones you do not know.
          </CardDescription>
        </div>
        <Button variant="outline" onClick={() => setConfirmAll(true)}>
          <LogOut aria-hidden /> Sign out everywhere
        </Button>
      </CardHeader>
      <CardContent>
        {sessions.isError && <Alert tone="error">{sessions.error.message}</Alert>}
        <ul className="flex flex-col divide-y">
          {sessions.data?.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center gap-3 py-3">
              <MonitorSmartphone className="size-5 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {session.device}
                  {session.current && <Badge tone="success">This device</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {session.ip ?? "Unknown address"} · last used {formatWhen(session.lastUsedAt)} ·
                  since {formatWhen(session.createdAt)}
                </p>
              </div>
              {!session.current && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(session.id)}
                  aria-label={`Sign out ${session.device}`}
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
      {confirmAll && (
        <ConfirmDialog
          title="Sign out everywhere?"
          description="Every device is signed out, this one too. You will need your password to come back."
          action="Sign out everywhere"
          pending={revokeAll.isPending}
          onConfirm={() => revokeAll.mutate()}
          onClose={() => setConfirmAll(false)}
        />
      )}
    </Card>
  );
}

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

function TokensCard({ me }: { me: Me }) {
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AccessToken | null>(null);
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
          <CardTitle>Access tokens</CardTitle>
          <CardDescription>
            Let scripts use the API as you, with only the scopes you pick.
          </CardDescription>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New token
        </Button>
      </CardHeader>
      <CardContent>
        {tokens.isError && <Alert tone="error">{tokens.error.message}</Alert>}
        {tokens.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">No tokens yet.</p>
        )}
        <ul className="flex flex-col divide-y">
          {tokens.data?.map((token) => (
            <li key={token.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {token.name}
                  <code className="text-xs text-muted-foreground">{token.prefix}…</code>
                </p>
                <p className="text-xs text-muted-foreground">
                  {token.scopes.join(", ")} · expires {formatWhen(token.expiresAt)} · last used{" "}
                  {formatWhen(token.lastUsedAt)}
                </p>
              </div>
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

export function AccountPage() {
  const session = useSession();
  if (session.status !== "signed_in") return null;
  const { me } = session;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <PageHeader title="Account" description="Your profile, password and how you sign in." />
      {me.impersonator && (
        <Alert tone="warning">
          You are acting as someone else. Their account settings are theirs to change.
        </Alert>
      )}
      {!me.impersonator && (
        <>
          <ProfileCard me={me} />
          <PasswordCard me={me} />
          <TwoFactorCard me={me} />
          <SessionsCard />
          <TokensCard me={me} />
        </>
      )}
    </div>
  );
}
