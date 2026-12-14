import { invitationInfoSchema, sessionTokenSchema } from "@umd/schemas";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PasswordMeter } from "@/components/password-meter";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { api, ApiError, apiSend } from "@/lib/api";
import { AuthLayout } from "./auth-layout";
import { startSession } from "./session";

function fieldError(error: unknown, path: string): string | undefined {
  return error instanceof ApiError
    ? error.fieldErrors.find((item) => item.path === path)?.message
    : undefined;
}

export function ForgotPasswordPage() {
  const send = useMutation({
    mutationFn: (email: string) =>
      apiSend("/auth/forgot-password", { method: "POST", body: { email } }),
  });
  return (
    <AuthLayout
      title="Reset your password"
      description="We will e-mail you a link that works for 30 minutes."
    >
      {send.isSuccess ? (
        <Alert tone="success">
          If an account uses this e-mail, the link is on its way. Check your inbox.
        </Alert>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            send.mutate(String(new FormData(event.currentTarget).get("email")));
          }}
        >
          {send.error && <Alert tone="error">{send.error.message}</Alert>}
          <Field id="email" label="E-mail">
            {(aria) => (
              <Input {...aria} name="email" type="email" autoComplete="email" required autoFocus />
            )}
          </Field>
          <Button type="submit" disabled={send.isPending}>
            Send the link
          </Button>
        </form>
      )}
      <Link
        to="/sign-in"
        className="text-center text-sm text-primary underline-offset-4 hover:underline"
      >
        Back to sign-in
      </Link>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const reset = useMutation({
    mutationFn: () =>
      apiSend("/auth/reset-password", { method: "POST", body: { token, password } }),
  });
  return (
    <AuthLayout
      title="Choose a new password"
      description="Every device signed in to your account will be signed out."
    >
      {reset.isSuccess ? (
        <>
          <Alert tone="success">Your password is changed.</Alert>
          <Button asChild>
            <Link to="/sign-in">Sign in</Link>
          </Button>
        </>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            reset.mutate();
          }}
        >
          {!token && (
            <Alert tone="error">
              This link is incomplete. Open the link from the e-mail again.
            </Alert>
          )}
          {reset.error && <Alert tone="error">{reset.error.message}</Alert>}
          <Field id="password" label="New password" error={fieldError(reset.error, "password")}>
            {(aria) => (
              <Input
                {...aria}
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </Field>
          <PasswordMeter password={password} />
          <Button type="submit" disabled={reset.isPending || !token}>
            Save the password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function AcceptInvitationPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [name, setName] = useState<string | null>(null);
  const invitation = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => api(`/auth/invitations/${encodeURIComponent(token)}`, invitationInfoSchema),
    enabled: token.length > 0,
    retry: false,
  });
  const accept = useMutation({
    mutationFn: () =>
      api("/auth/invitations/accept", sessionTokenSchema, {
        method: "POST",
        body: { token, name: name ?? invitation.data?.name, password },
      }),
    onSuccess: (session) => {
      startSession(session);
      void navigate("/", { replace: true });
    },
  });
  return (
    <AuthLayout
      title="Accept the invitation"
      description="Choose a password to finish your account."
    >
      {invitation.isPending && token && (
        <p className="text-sm text-muted-foreground">Checking the invitation…</p>
      )}
      {(invitation.error || !token) && (
        <Alert tone="error">
          {invitation.error?.message ??
            "This link is incomplete. Open the link from the e-mail again."}
        </Alert>
      )}
      {invitation.data && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            accept.mutate();
          }}
        >
          {accept.error && <Alert tone="error">{accept.error.message}</Alert>}
          <Field id="email" label="E-mail">
            {(aria) => (
              <Input {...aria} value={invitation.data.email} readOnly autoComplete="username" />
            )}
          </Field>
          <Field id="name" label="Your name" error={fieldError(accept.error, "name")}>
            {(aria) => (
              <Input
                {...aria}
                value={name ?? invitation.data.name}
                onChange={(event) => setName(event.target.value)}
                required
                autoComplete="name"
              />
            )}
          </Field>
          <Field
            id="password"
            label="Password"
            hint="At least 12 characters; a few unrelated words work well."
            error={fieldError(accept.error, "password")}
          >
            {(aria) => (
              <Input
                {...aria}
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </Field>
          <PasswordMeter
            password={password}
            email={invitation.data.email}
            name={name ?? invitation.data.name}
          />
          <Button type="submit" disabled={accept.isPending}>
            Create my account
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
