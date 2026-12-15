import { statsOverviewSchema, type StatsOverview } from "@umd/schemas";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { Link } from "react-router";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { can, useSession } from "@/features/auth/session";
import { useHealth } from "@/features/health/use-health";
import { apiGet } from "@/lib/api";

const numberFormat = new Intl.NumberFormat();
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const failureReasons: Record<string, string> = {
  wrong_password: "Wrong password",
  wrong_code: "Wrong 2FA code",
  wrong_recovery_code: "Wrong recovery code",
  status_invited: "Invitation not accepted yet",
  status_suspended: "Account suspended",
  status_deleted: "Account deleted",
};

const shortDate = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`;
}

/** Change against the previous period as a signed percentage, or null when there is nothing to compare. */
export function trend(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function Kpi({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-3xl font-semibold tabular-nums">{numberFormat.format(value)}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </Card>
  );
}

function SignupChart({ daily }: { daily: StatsOverview["signups"]["daily"] }) {
  const max = Math.max(1, ...daily.map((day) => day.count));
  return (
    <figure className="flex flex-col gap-2">
      <div className="flex h-40 items-end gap-[2px]" aria-hidden>
        {daily.map((day) => (
          <div
            key={day.date}
            title={`${shortDate.format(new Date(day.date))}: ${day.count}`}
            className="min-h-[2px] flex-1 rounded-t-sm bg-primary/80"
            style={{ height: `${(day.count / max) * 100}%` }}
          />
        ))}
      </div>
      {daily.length > 0 && (
        <div className="flex justify-between text-xs text-muted-foreground" aria-hidden>
          <span>{shortDate.format(new Date(daily[0]!.date))}</span>
          <span>{shortDate.format(new Date(daily.at(-1)!.date))}</span>
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr>
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">New users</th>
            </tr>
          </thead>
          <tbody>
            {daily.map((day) => (
              <tr key={day.date} className="border-t">
                <td className="py-1">{shortDate.format(new Date(day.date))}</td>
                <td className="py-1 text-right tabular-nums">{day.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function Stats() {
  const stats = useQuery({
    queryKey: ["stats"],
    queryFn: () => apiGet("/stats/overview", statsOverviewSchema),
  });
  if (stats.isPending) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle className="size-4 animate-spin" aria-hidden /> Loading figures…
      </p>
    );
  }
  if (stats.isError)
    return <Alert tone="error">The figures could not be loaded: {stats.error.message}</Alert>;
  const { users, signups, roles, failedLogins } = stats.data;
  const change = trend(signups.last30Days, signups.previous30Days);
  const roleTotal = Math.max(
    1,
    roles.reduce((sum, role) => sum + role.count, 0),
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi
          label="All users"
          value={users.total}
          note={`${numberFormat.format(users.suspended)} suspended`}
        />
        <Kpi
          label="Active"
          value={users.active}
          note={`${numberFormat.format(users.activeLast30Days)} signed in this month`}
        />
        <Kpi label="Invited" value={users.invited} note="Waiting to accept" />
        <Kpi label="Failed sign-ins" value={failedLogins.last24Hours} note="In the last 24 hours" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>New users</CardTitle>
            <CardDescription>
              {numberFormat.format(signups.last30Days)} in the last 30 days
              {change !== null &&
                ` (${change >= 0 ? "+" : ""}${change}% against the 30 days before)`}
              .
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SignupChart daily={signups.daily} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Users by role</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {roles.map((role) => (
                <li key={role.key} className="flex flex-col gap-1 text-sm">
                  <span className="flex justify-between">
                    <span>{role.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {numberFormat.format(role.count)}
                    </span>
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${(role.count / roleTotal) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Recent failed sign-ins</CardTitle>
          <CardDescription>
            The full history is in the{" "}
            <Link to="/audit" className="underline underline-offset-4">
              audit log
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          {failedLogins.recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">None. All sign-ins went through.</p>
          ) : (
            <div
              className="relative overflow-x-auto"
              role="region"
              aria-label="Recent failed sign-ins"
              tabIndex={0}
            >
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">Email</th>
                    <th className="py-2 pr-4 font-medium">Reason</th>
                    <th className="py-2 pr-4 font-medium">IP</th>
                    <th className="py-2 font-medium">When</th>
                  </tr>
                </thead>
                <tbody>
                  {failedLogins.recent.map((item) => (
                    <tr key={`${item.email}-${item.createdAt}`} className="border-t">
                      <td className="py-2 pr-4">{item.email}</td>
                      <td className="py-2 pr-4">{failureReasons[item.reason] ?? item.reason}</td>
                      <td className="py-2 pr-4 font-mono text-xs">{item.ip ?? "—"}</td>
                      <td className="py-2 whitespace-nowrap">
                        {dateTime.format(new Date(item.createdAt))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function ApiHealth() {
  const health = useHealth();
  return (
    <Card aria-live="polite">
      <CardHeader>
        <CardTitle>API</CardTitle>
        <CardDescription>Answers from the server this page was loaded from.</CardDescription>
      </CardHeader>
      <CardContent>
        {health.isPending && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Checking…
          </p>
        )}
        {health.isError && (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <CircleX className="size-4" aria-hidden /> The API does not answer.
          </p>
        )}
        {health.data && (
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="mt-1 flex items-center gap-2 font-medium text-success">
                <CircleCheck className="size-4" aria-hidden />
                {health.data.status === "ok" ? "Running" : "Degraded"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Version</dt>
              <dd className="mt-1 font-medium">{health.data.version}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Uptime</dt>
              <dd className="mt-1 font-medium">{formatUptime(health.data.uptimeSeconds)}</dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

export function OverviewPage() {
  const session = useSession();
  if (session.status !== "signed_in") return null;
  const { me } = session;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <PageHeader
        title="Overview"
        description={`Hello, ${me.user.name}. Here is how things stand.`}
      />
      {can(me, "audit:read") && <Stats />}
      <ApiHealth />
    </div>
  );
}
