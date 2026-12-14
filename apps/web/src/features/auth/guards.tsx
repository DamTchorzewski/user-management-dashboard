import { type Permission } from "@umd/schemas";
import { LoaderCircle } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { can, restoreSession, useSession } from "./session";

let restoring: Promise<void> | null = null;

/** Waits for the session check on page load, then shows the app or the sign-in page. */
export function RequireSession() {
  const session = useSession();
  const location = useLocation();
  useEffect(() => {
    if (session.status === "loading") restoring ??= restoreSession();
  }, [session.status]);
  if (session.status === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center" role="status">
        <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }
  if (session.status === "signed_out") {
    return (
      <Navigate to="/sign-in" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }
  return <Outlet />;
}

/** Signed-out pages: a signed-in user goes back to the page they came from. */
export function GuestOnly() {
  const session = useSession();
  const location = useLocation();
  useEffect(() => {
    if (session.status === "loading") restoring ??= restoreSession();
  }, [session.status]);
  if (session.status === "signed_in") {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from?.startsWith("/") && !from.startsWith("//") ? from : "/"} replace />;
  }
  return <Outlet />;
}

/** Hides a page from a user without the permission (the API refuses it anyway). */
export function RequirePermission({
  needs,
  children,
}: {
  needs: Permission[];
  children: ReactNode;
}) {
  const session = useSession();
  if (session.status !== "signed_in") return null;
  if (!can(session.me, ...needs)) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-2 py-16">
        <h1 className="text-2xl font-semibold tracking-tight">No access</h1>
        <p className="text-muted-foreground">
          Your role does not include this page. Ask an administrator if you need it.
        </p>
      </div>
    );
  }
  return children;
}
