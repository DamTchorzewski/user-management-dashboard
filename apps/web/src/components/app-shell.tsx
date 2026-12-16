import { type Permission, PRODUCT_NAME } from "@umd/schemas";
import {
  BookOpen,
  FileClock,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Search,
  ShieldCheck,
  ShieldHalf,
  UserCog,
  UserPlus,
  UsersRound,
  Webhook,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toast";
import { can, signOut, stopImpersonation, useSession } from "@/features/auth/session";
import { useHealth } from "@/features/health/use-health";
import { cn } from "@/lib/utils";

const navItems: { to: string; label: string; icon: typeof UsersRound; needs: Permission[] }[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, needs: [] },
  { to: "/users", label: "Users & directory", icon: UsersRound, needs: ["users:read"] },
  { to: "/roles", label: "Role matrix (RBAC)", icon: ShieldCheck, needs: ["users:read"] },
  { to: "/audit", label: "Audit log", icon: FileClock, needs: ["audit:read"] },
  { to: "/integrations", label: "API keys & webhooks", icon: Webhook, needs: [] },
  { to: "/account", label: "Passkeys & account", icon: UserCog, needs: [] },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
    isActive && "bg-accent text-accent-foreground",
  );

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function ImpersonationBanner({ name, email, by }: { name: string; email: string; by: string }) {
  const navigate = useNavigate();
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-3 bg-amber-400 px-4 py-2 text-sm text-black"
    >
      <span>
        <KeyRound className="mr-1 inline size-4 align-text-bottom" aria-hidden />
        You are acting as <strong>{name}</strong> ({email}). Every change is logged as made by {by}{" "}
        on their behalf.
      </span>
      <Button
        size="sm"
        variant="outline"
        className="border-black/30 bg-white/80 text-black hover:bg-white"
        onClick={() => void stopImpersonation().then(() => navigate("/users"))}
      >
        Stop impersonating
      </Button>
    </div>
  );
}

/** One search in the top bar: Enter opens the users list filtered by the text (Ctrl K or ⌘K focuses it). */
function GlobalSearch() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <form
      role="search"
      className="relative hidden max-w-md flex-1 md:block"
      onSubmit={(event) => {
        event.preventDefault();
        const text = input.current?.value.trim() ?? "";
        void navigate(text ? `/users?search=${encodeURIComponent(text)}` : "/users");
      }}
    >
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        ref={input}
        type="search"
        aria-label="Find a user"
        aria-keyshortcuts="Control+K Meta+K"
        placeholder="Find a user by name or e-mail…"
        className="h-9 w-full rounded-lg border bg-background pr-16 pl-9 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      />
      <kbd
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border px-1.5 text-[11px] text-muted-foreground"
      >
        Ctrl K
      </kbd>
    </form>
  );
}

/** "All services operational" from /api/health, refreshed every 30 seconds. */
function ServiceStatus() {
  const health = useHealth();
  const ok = health.data?.status === "ok";
  const label = health.isPending
    ? "Checking services…"
    : ok
      ? "All services operational"
      : "The API is not answering";
  return (
    <p className="hidden items-center gap-2 text-sm lg:flex" role="status" aria-live="polite">
      <span
        className={cn(
          "size-2 rounded-full",
          health.isPending ? "bg-muted-foreground" : ok ? "bg-success" : "bg-destructive",
        )}
        aria-hidden
      />
      <span className={cn(ok ? "text-success" : "text-muted-foreground")}>{label}</span>
    </p>
  );
}

export function AppShell() {
  const session = useSession();
  const navigate = useNavigate();
  if (session.status !== "signed_in") return null;
  const { me } = session;
  const leave = () => void signOut().then(() => navigate("/sign-in"));
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      {me.impersonator && (
        <ImpersonationBanner name={me.user.name} email={me.user.email} by={me.impersonator.name} />
      )}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-card/95 px-4 py-3 backdrop-blur md:px-6">
        <span className="flex items-center gap-2.5 font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <ShieldHalf className="size-4" aria-hidden />
          </span>
          <span className="hidden sm:inline">{PRODUCT_NAME}</span>
        </span>
        <span className="hidden rounded-md border px-2 py-0.5 text-xs text-muted-foreground md:inline">
          Self-hosted v{__APP_VERSION__}
        </span>
        {can(me, "users:read") && <GlobalSearch />}
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <ServiceStatus />
          {can(me, "users:write") && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void navigate("/users", { state: { invite: true } })}
            >
              <UserPlus aria-hidden /> <span className="hidden sm:inline">Invite user</span>
              <span className="sr-only sm:hidden">Invite user</span>
            </Button>
          )}
          <ThemeToggle />
          {!me.impersonator && (
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Sign out"
              onClick={leave}
            >
              <LogOut aria-hidden />
            </Button>
          )}
          <span
            className="grid size-8 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground"
            title={`${me.user.name} · ${me.roleName}`}
            aria-hidden
          >
            {initials(me.user.name)}
          </span>
        </div>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="flex shrink-0 flex-col border-b bg-card md:sticky md:top-[57px] md:h-[calc(100dvh-57px)] md:w-64 md:border-r md:border-b-0">
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto p-2 md:flex-col md:p-3">
            {navItems
              .filter((item) => can(me, ...item.needs))
              .map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} end={to === "/"} className={linkClass}>
                  <Icon className="size-4" aria-hidden />
                  {label}
                </NavLink>
              ))}
            <a href="/api/docs" className={linkClass({ isActive: false })}>
              <BookOpen className="size-4" aria-hidden />
              API reference
            </a>
          </nav>
          <div className="mt-auto hidden flex-col gap-2 border-t p-4 md:flex">
            <p className="truncate text-sm font-medium">{me.user.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {me.user.email} · {me.roleName}
            </p>
            {!me.impersonator && (
              <Button variant="outline" size="sm" onClick={leave}>
                <LogOut aria-hidden /> Sign out
              </Button>
            )}
          </div>
        </aside>
        <main id="main" className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
