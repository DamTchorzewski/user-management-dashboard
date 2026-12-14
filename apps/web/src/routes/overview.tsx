import { CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useHealth } from "@/features/health/use-health";

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`;
}

export function OverviewPage() {
  const health = useHealth();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
        <p className="text-muted-foreground">The state of this installation.</p>
      </header>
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
    </div>
  );
}
