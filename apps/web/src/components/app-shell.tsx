import { type Permission } from "@umd/schemas";
import {
  BookOpen,
  FileClock,
  KeyRound,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  UserCog,
  UsersRound,
} from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toast";
import { can, signOut, stopImpersonation, useSession } from "@/features/auth/session";
import { cn } from "@/lib/utils";

const navItems: { to: string; label: string; icon: typeof UsersRound; needs: Permission[] }[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard, needs: [] },
  { to: "/users", label: "Users", icon: UsersRound, needs: ["users:read"] },
  { to: "/roles", label: "Roles", icon: ShieldCheck, needs: ["users:read"] },
  { to: "/audit", label: "Audit log", icon: FileClock, needs: ["audit:read"] },
  { to: "/account", label: "Account", icon: UserCog, needs: [] },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground",
    isActive && "bg-accent text-accent-foreground",
  );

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

export function AppShell() {
  const session = useSession();
  const navigate = useNavigate();
  if (session.status !== "signed_in") return null;
  const { me } = session;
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
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="flex shrink-0 flex-col border-b bg-card md:sticky md:top-0 md:h-dvh md:w-60 md:border-r md:border-b-0">
          <div className="flex items-center justify-between gap-2 px-4 py-4">
            <span className="flex items-center gap-2 font-semibold">
              <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
                <UsersRound className="size-4" aria-hidden />
              </span>
              User Management
            </span>
            <div className="flex items-center gap-1">
              {!me.impersonator && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  aria-label="Sign out"
                  onClick={() => void signOut().then(() => navigate("/sign-in"))}
                >
                  <LogOut aria-hidden />
                </Button>
              )}
              <ThemeToggle />
            </div>
          </div>
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col">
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
              API docs
            </a>
          </nav>
          <div className="mt-auto hidden flex-col gap-2 border-t px-4 py-4 md:flex">
            <p className="truncate text-sm font-medium">{me.user.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {me.user.email} · {me.roleName}
            </p>
            {!me.impersonator && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void signOut().then(() => navigate("/sign-in"))}
              >
                <LogOut aria-hidden /> Sign out
              </Button>
            )}
            <p className="text-xs text-muted-foreground">v{__APP_VERSION__}</p>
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
