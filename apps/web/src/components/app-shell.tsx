import { BookOpen, LayoutDashboard, UsersRound } from "lucide-react";
import { NavLink, Outlet } from "react-router";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const navItems = [{ to: "/", label: "Overview", icon: LayoutDashboard }] as const;

export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="flex shrink-0 flex-col border-b bg-card md:w-60 md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-2 px-4 py-4">
          <span className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <UsersRound className="size-4" aria-hidden />
            </span>
            User Management
          </span>
          <ThemeToggle />
        </div>
        <nav aria-label="Main" className="flex gap-1 px-2 pb-2 md:flex-col">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  isActive && "bg-accent text-accent-foreground",
                )
              }
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </NavLink>
          ))}
          <a
            href="/api/docs"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          >
            <BookOpen className="size-4" aria-hidden />
            API docs
          </a>
        </nav>
        <p className="mt-auto hidden px-4 py-4 text-xs text-muted-foreground md:block">
          v{__APP_VERSION__}
        </p>
      </aside>
      <main id="main" className="flex-1 px-4 py-6 md:px-8 md:py-8">
        <Outlet />
      </main>
    </div>
  );
}
