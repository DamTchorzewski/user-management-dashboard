import { type AuditEntry, auditActions, auditPageSchema } from "@umd/schemas";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ChevronDown, Download } from "lucide-react";
import { Fragment, useState } from "react";
import { useSearchParams } from "react-router";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate } from "@/features/users/users-page";
import { toast } from "@/components/ui/toast";
import { api, downloadFile, queryString } from "@/lib/api";
import { cn } from "@/lib/utils";

function show(value: unknown): string {
  if (value === null || value === undefined) return "—";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** Before → after of the changed fields, then the full records. */
function DiffView({ entry }: { entry: AuditEntry }) {
  return (
    <div className="flex flex-col gap-3 py-2">
      {entry.diff.length > 0 ? (
        <table className="w-full max-w-2xl text-xs">
          <caption className="sr-only">Changed fields</caption>
          <thead className="text-left text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 pr-4 font-medium">
                Field
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                Before
              </th>
              <th scope="col" className="py-1 font-medium">
                After
              </th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {entry.diff.map((change) => (
              <tr key={change.field}>
                <td className="py-1 pr-4">{change.field}</td>
                <td className="py-1 pr-4">
                  <span className="rounded bg-destructive/10 px-1 text-destructive line-through">
                    {show(change.before)}
                  </span>
                </td>
                <td className="py-1">
                  <span className="rounded bg-success/10 px-1 text-success">
                    {show(change.after)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-xs text-muted-foreground">No field changes recorded.</p>
      )}
      <p className="text-xs text-muted-foreground">
        IP {entry.ip ?? "—"} · {entry.userAgent ?? "no User-Agent"}
      </p>
    </div>
  );
}

export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<string | null>(null);
  const page = Math.max(1, Number(params.get("page")) || 1);
  const filters = {
    search: params.get("search") ?? "",
    action: params.get("action") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
  };
  const set = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!("page" in change)) next.delete("page");
    setParams(next, { replace: true });
  };
  const log = useQuery({
    queryKey: ["audit", filters, page],
    queryFn: () => api(`/audit${queryString({ ...filters, page, pageSize: 25 })}`, auditPageSchema),
    placeholderData: keepPreviousData,
  });
  const pages = Math.max(1, Math.ceil((log.data?.total ?? 0) / 25));
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <PageHeader
        title="Audit log"
        description="Every change and sign-in, newest first. Entries cannot be edited or deleted."
        actions={(["csv", "json"] as const).map((format) => (
          <Button
            key={format}
            variant="outline"
            onClick={() =>
              void downloadFile(
                `/audit/export${queryString({ ...filters, format })}`,
                `audit-log.${format}`,
              ).catch((error: Error) => toast(error.message, "error"))
            }
          >
            <Download aria-hidden /> {format.toUpperCase()}
          </Button>
        ))}
      />
      <form
        role="search"
        aria-label="Filter the audit log"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-search">Search</Label>
          <Input
            id="audit-search"
            type="search"
            placeholder="Who or what (e-mail)"
            defaultValue={filters.search}
            onChange={(event) => set({ search: event.target.value })}
            className="sm:w-60"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-action">Action</Label>
          <Select
            id="audit-action"
            value={filters.action}
            onChange={(event) => set({ action: event.target.value })}
            className="sm:w-56"
          >
            <option value="">All actions</option>
            {auditActions.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-from">From</Label>
          <Input
            id="audit-from"
            type="date"
            value={filters.from}
            onChange={(event) => set({ from: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-to">To</Label>
          <Input
            id="audit-to"
            type="date"
            value={filters.to}
            onChange={(event) => set({ to: event.target.value })}
          />
        </div>
      </form>
      {log.error && <Alert tone="error">{log.error.message}</Alert>}
      <div
        className="relative overflow-x-auto rounded-xl border bg-card"
        role="region"
        aria-label="Audit log table"
        tabIndex={0}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">Audit entries; open a row to see what changed.</caption>
          <thead className="border-b bg-muted/50 text-left text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                When
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Who
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Action
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Resource
              </th>
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody className={cn(log.isFetching && "opacity-70")}>
            {log.data?.items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                  Nothing matches the filters.
                </td>
              </tr>
            )}
            {log.data?.items.map((entry) => (
              <Fragment key={entry.id}>
                <tr className="border-b hover:bg-muted/40">
                  <td className="px-3 py-2 whitespace-nowrap">
                    {formatDate(entry.createdAt, true)}
                  </td>
                  <td className="px-3 py-2">
                    {entry.actor ? (
                      entry.actor.email
                    ) : (
                      <span className="text-muted-foreground">System</span>
                    )}
                    {entry.impersonator && (
                      <Badge tone="warning" className="ml-2">
                        by {entry.impersonator.email}
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Badge
                      tone={
                        entry.action === "auth.login_failed" ||
                        entry.action === "auth.refresh_reused"
                          ? "danger"
                          : "neutral"
                      }
                    >
                      {entry.action}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {entry.resourceType}
                    {entry.resourceLabel && `: ${entry.resourceLabel}`}
                  </td>
                  <td className="px-3 py-1 text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-expanded={open === entry.id}
                      aria-controls={`audit-${entry.id}`}
                      aria-label={`Details of ${entry.action}`}
                      onClick={() => setOpen(open === entry.id ? null : entry.id)}
                    >
                      <ChevronDown
                        className={cn("transition-transform", open === entry.id && "rotate-180")}
                        aria-hidden
                      />
                    </Button>
                  </td>
                </tr>
                {open === entry.id && (
                  <tr id={`audit-${entry.id}`} className="border-b bg-muted/30">
                    <td colSpan={5} className="px-3">
                      <DiffView entry={entry} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
        <span aria-live="polite">
          Page {page} of {pages} · {log.data?.total ?? 0} entries
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => set({ page: String(page - 1) })}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next page"
          disabled={page >= pages}
          onClick={() => set({ page: String(page + 1) })}
        >
          <ChevronRight aria-hidden />
        </Button>
      </nav>
    </div>
  );
}
