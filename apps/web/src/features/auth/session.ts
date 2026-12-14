import { type Me, type Permission, type SessionToken } from "@umd/schemas";
import { useSyncExternalStore } from "react";
import { apiSend, onSessionChange, refreshSession, setAccessToken } from "@/lib/api";

export type SessionState =
  | { status: "loading" }
  | { status: "signed_out"; reason?: string }
  | { status: "signed_in"; me: Me };

let state: SessionState = { status: "loading" };
/** The SuperAdmin's own token while impersonating, to come back to. */
let stashedToken: string | null = null;
const listeners = new Set<() => void>();

function set(next: SessionState): void {
  state = next;
  for (const listener of listeners) listener();
}

onSessionChange((session) => {
  if (session) {
    stashedToken = null;
    set({ status: "signed_in", me: session.me });
  } else if (state.status !== "signed_out") {
    set({ status: "signed_out", reason: "Your session has ended. Sign in again." });
  }
});

export function useSession(): SessionState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** On page load: the refresh cookie, if any, gives a session. */
export async function restoreSession(): Promise<void> {
  const session = await refreshSession();
  if (!session) set({ status: "signed_out" });
}

export function startSession(session: SessionToken): void {
  setAccessToken(session.accessToken);
  set({ status: "signed_in", me: session.me });
}

export function updateMe(me: Me): void {
  if (state.status === "signed_in") set({ status: "signed_in", me });
}

export async function signOut(): Promise<void> {
  await apiSend("/auth/logout", { method: "POST" }).catch(() => undefined);
  setAccessToken(null);
  stashedToken = null;
  set({ status: "signed_out" });
}

export function startImpersonation(session: SessionToken, ownToken: string | null): void {
  stashedToken = ownToken;
  startSession(session);
}

/** Back to the SuperAdmin: the stashed token, or a refresh when it has expired. */
export async function stopImpersonation(): Promise<void> {
  setAccessToken(stashedToken);
  stashedToken = null;
  const session = await refreshSession();
  if (!session) set({ status: "signed_out" });
}

export function can(me: Me, ...needed: Permission[]): boolean {
  return needed.every((permission) => me.permissions.includes(permission));
}
