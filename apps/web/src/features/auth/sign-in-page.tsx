import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import { loginResultSchema, passkeyOptionsSchema, sessionTokenSchema } from "@umd/schemas";
import { Fingerprint } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { AuthLayout } from "./auth-layout";
import { startSession, useSession } from "./session";

export function SignInPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = useSession();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const [challenge, setChallenge] = useState<string | null>(null);
  const [useRecovery, setUseRecovery] = useState(false);

  const login = useMutation({
    mutationFn: (form: FormData) =>
      api("/auth/login", loginResultSchema, {
        method: "POST",
        body: { email: form.get("email"), password: form.get("password") },
      }),
    onSuccess: (result) => {
      if (result.status === "two_factor_required") {
        setChallenge(result.challenge);
        return;
      }
      startSession(result);
      void navigate(from, { replace: true });
    },
  });

  const passkey = useMutation({
    mutationFn: async () => {
      const { challenge: token, options } = await api(
        "/auth/passkey/options",
        passkeyOptionsSchema,
        {
          method: "POST",
        },
      );
      const response = await startAuthentication({ optionsJSON: options as never });
      return api("/auth/passkey", sessionTokenSchema, {
        method: "POST",
        body: { challenge: token, response },
      });
    },
    onSuccess: (result) => {
      startSession(result);
      void navigate(from, { replace: true });
    },
  });
  const passkeyError =
    passkey.error && !["NotAllowedError", "AbortError"].includes(passkey.error.name)
      ? passkey.error.message
      : null;

  const second = useMutation({
    mutationFn: (form: FormData) =>
      api("/auth/login/two-factor", sessionTokenSchema, {
        method: "POST",
        body: useRecovery
          ? { challenge, recoveryCode: form.get("recoveryCode") }
          : { challenge, code: form.get("code") },
      }),
    onSuccess: (result) => {
      startSession(result);
      void navigate(from, { replace: true });
    },
  });

  if (challenge) {
    return (
      <AuthLayout
        title="Two-step sign-in"
        description={
          useRecovery
            ? "Enter one of your recovery codes."
            : "Enter the 6-digit code from your authenticator app."
        }
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            second.mutate(new FormData(event.currentTarget));
          }}
        >
          {second.error && <Alert tone="error">{second.error.message}</Alert>}
          {useRecovery ? (
            <Field id="recoveryCode" label="Recovery code">
              {(aria) => (
                <Input
                  {...aria}
                  name="recoveryCode"
                  autoComplete="off"
                  placeholder="xxxxx-xxxxx"
                  required
                  autoFocus
                />
              )}
            </Field>
          ) : (
            <Field id="code" label="Code">
              {(aria) => (
                <Input
                  {...aria}
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoFocus
                />
              )}
            </Field>
          )}
          <Button type="submit" disabled={second.isPending}>
            {second.isPending ? "Checking…" : "Sign in"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setUseRecovery(!useRecovery)}>
            {useRecovery ? "Use the authenticator app" : "Use a recovery code"}
          </Button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Sign in" description="Use the e-mail and password of your account.">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          login.mutate(new FormData(event.currentTarget));
        }}
      >
        {session.status === "signed_out" && session.reason && !login.error && (
          <Alert>{session.reason}</Alert>
        )}
        {login.error && <Alert tone="error">{login.error.message}</Alert>}
        {passkeyError && <Alert tone="error">{passkeyError}</Alert>}
        <Field id="email" label="E-mail">
          {(aria) => (
            <Input {...aria} name="email" type="email" autoComplete="username" required autoFocus />
          )}
        </Field>
        <Field id="password" label="Password">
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
        <Button type="submit" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </Button>
        {browserSupportsWebAuthn() && (
          <>
            <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
              or
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={passkey.isPending}
              onClick={() => passkey.mutate()}
            >
              <Fingerprint aria-hidden />
              {passkey.isPending ? "Waiting for your passkey…" : "Sign in with a passkey"}
            </Button>
          </>
        )}
        <Link
          to="/forgot-password"
          className="text-center text-sm text-primary underline-offset-4 hover:underline"
        >
          Forgot your password?
        </Link>
      </form>
    </AuthLayout>
  );
}
