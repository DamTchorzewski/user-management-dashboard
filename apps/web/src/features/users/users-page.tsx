import {
  canManageUser,
  type RoleInfo,
  type SortKey,
  type User,
  type UserSortField,
  userSortFields,
  type UserStatus,
  userStatuses,
} from "@umd/schemas";
import {
  type ColumnVisibilityState,
  columnVisibilityFeature,
  createColumnHelper,
  type OnChangeFn,
  rowSelectionFeature,
  type RowSelectionState,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { statsOverviewSchema } from "@umd/schemas";
import { DropdownMenu } from "radix-ui";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  FileUp,
  MoreHorizontal,
  UserPlus,
  X,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Label, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "@/components/ui/toast";
import { can, startImpersonation, useSession } from "@/features/auth/session";
import { KpiCards } from "@/features/dashboard/overview-page";
import { apiGet, getAccessToken } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ConfirmDialog, EditUserDialog, grantableRoles, InviteDialog } from "./user-dialogs";
import {
  downloadExport,
  MAX_SORT_KEYS,
  PAGE_SIZES,
  useBulkAction,
  useDeleteUser,
  useImpersonate,
  useResendInvitation,
  useRoles,
  useUsers,
  useUsersView,
  type UsersView,
  viewQuery,
} from "./use-users";

const statusLabels: Record<UserStatus, string> = {
  active: "Active",
  invited: "Invited",
  suspended: "Suspended",
  deleted: "Deleted",
};

const statusTone = {
  active: "success",
  invited: "accent",
  suspended: "warning",
  deleted: "danger",
} as const;

/** Initials on a colour picked from the id, so a person keeps the same colour everywhere. */
function Avatar({ user }: { user: User }) {
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const hue = [...user.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white"
      style={{ backgroundColor: `oklch(0.55 0.12 ${hue})` }}
    >
      {initials}
    </span>
  );
}

export function StatusBadge({ status }: { status: UserStatus }) {
  return <Badge tone={statusTone[status]}>{statusLabels[status]}</Badge>;
}

const COLUMNS_KEY = "umd-users-columns";

/** Column visibility, remembered in this browser. */
function useColumnVisibility(): [ColumnVisibilityState, OnChangeFn<ColumnVisibilityState>] {
  const [visibility, setVisibility] = useState<ColumnVisibilityState>(() => {
    try {
      return JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "{}") as ColumnVisibilityState;
    } catch {
      return {};
    }
  });
  const update: OnChangeFn<ColumnVisibilityState> = (updater) =>
    setVisibility((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      localStorage.setItem(COLUMNS_KEY, JSON.stringify(next));
      return next;
    });
  return [visibility, update];
}

/** Headless table model (TanStack Table): visibility, selection and multi-column sorting done on the server. */
const features = tableFeatures({ columnVisibilityFeature, rowSelectionFeature, rowSortingFeature });
const helper = createColumnHelper<typeof features, User>();
const emptyUsers: User[] = [];

const toSorting = (sort: SortKey<UserSortField>[]): SortingState =>
  sort.map((key) => ({ id: key.field, desc: key.order === "desc" }));

const fromSorting = (sorting: SortingState): SortKey<UserSortField>[] =>
  sorting
    .filter((entry) => (userSortFields as readonly string[]).includes(entry.id))
    .map((entry) => ({ field: entry.id as UserSortField, order: entry.desc ? "desc" : "asc" }));

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatDate(value: string | null, withTime = false): string {
  if (!value) return "Never";
  return (withTime ? dateTimeFormat : dateFormat).format(new Date(value));
}

/** The search box writes to the URL 300 ms after the last key. */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  // The URL changed from outside (clear filters, back button): show its value.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="user-search">Search</Label>
      <Input
        id="user-search"
        type="search"
        placeholder="Name or e-mail"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="sm:w-64"
      />
    </div>
  );
}

function MultiSelectMenu<T extends string>({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (values: T[]) => void;
}) {
  const summary =
    selected.length === 0
      ? "All"
      : selected.length === 1
        ? options.find((option) => option.value === selected[0])?.label
        : `${selected.length} selected`;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium" id={`${label}-label`}>
        {label}
      </span>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            variant="outline"
            className="justify-between sm:w-40"
            aria-labelledby={`${label}-label ${label}-value`}
          >
            <span id={`${label}-value`}>{summary}</span>
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            className="z-50 min-w-48 rounded-md border bg-card p-1 shadow-md"
          >
            {options.map((option) => (
              <DropdownMenu.CheckboxItem
                key={option.value}
                checked={selected.includes(option.value)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) =>
                  onChange(
                    checked
                      ? [...selected, option.value]
                      : selected.filter((value) => value !== option.value),
                  )
                }
                className="flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent"
              >
                <span
                  className={cn(
                    "grid size-4 place-items-center rounded border",
                    selected.includes(option.value) && "bg-primary text-primary-foreground",
                  )}
                  aria-hidden
                >
                  {selected.includes(option.value) && "✓"}
                </span>
                {option.label}
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}

function BulkBar({
  ids,
  roles,
  onDone,
  query,
}: {
  ids: string[];
  roles: RoleInfo[];
  onDone: () => void;
  query: string;
}) {
  const bulk = useBulkAction();
  const [role, setRole] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const run = (action: "set_role" | "suspend" | "activate" | "delete") =>
    bulk.mutate(
      { ids, action, ...(action === "set_role" && { role }) },
      {
        onSuccess: (result) => {
          toast(
            `${result.updated} updated${result.skipped.length ? `, ${result.skipped.length} skipped (${result.skipped[0]!.reason.toLowerCase()})` : ""}.`,
            result.updated === 0 ? "error" : "success",
          );
          setConfirmDelete(false);
          onDone();
        },
        onError: (error) => toast(error.message, "error"),
      },
    );
  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-accent/60 px-3 py-2"
    >
      <span className="text-sm font-medium">{ids.length} selected</span>
      <Label htmlFor="bulk-role" className="sr-only">
        New role
      </Label>
      <Select
        id="bulk-role"
        value={role}
        onChange={(event) => setRole(event.target.value)}
        className="h-8 w-40"
      >
        <option value="">Change role to…</option>
        {roles.map((option) => (
          <option key={option.key} value={option.key}>
            {option.name}
          </option>
        ))}
      </Select>
      <Button
        size="sm"
        variant="outline"
        disabled={!role || bulk.isPending}
        onClick={() => run("set_role")}
      >
        Apply
      </Button>
      <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => run("suspend")}>
        Suspend
      </Button>
      <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => run("activate")}>
        Reactivate
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() =>
          void downloadExport(`${query}${query ? "&" : "?"}ids=${ids.join(",")}`, "csv")
        }
      >
        <Download aria-hidden /> Export
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="text-destructive"
        disabled={bulk.isPending}
        onClick={() => setConfirmDelete(true)}
      >
        Delete
      </Button>
      <Button size="sm" variant="ghost" onClick={onDone} aria-label="Clear the selection">
        <X aria-hidden />
      </Button>
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete ${ids.length} user${ids.length === 1 ? "" : "s"}?`}
          description="They are signed out and cannot sign in. The records stay in the audit log and can be restored."
          action="Delete"
          pending={bulk.isPending}
          onConfirm={() => run("delete")}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}

/** The key figures above the table; nothing while they load or when they cannot be read. */
function UsersFigures() {
  const stats = useQuery({
    queryKey: ["stats"],
    queryFn: () => apiGet("/stats/overview", statsOverviewSchema),
  });
  return stats.data ? <KpiCards stats={stats.data} /> : null;
}

export function UsersPage() {
  const session = useSession();
  const navigate = useNavigate();
  const [view, setView] = useUsersView();
  const users = useUsers(view);
  const roles = useRoles();
  const [columnVisibility, setColumnVisibility] = useColumnVisibility();
  // The selection belongs to one page of one view: a new filter, sort or page starts empty.
  const selectionScope = `${viewQuery(view)}|${view.page}|${view.pageSize}`;
  const [selection, setSelection] = useState<{ scope: string; rows: RowSelectionState }>({
    scope: selectionScope,
    rows: {},
  });
  const rowSelection = selection.scope === selectionScope ? selection.rows : {};
  const setRowSelection = (
    update: RowSelectionState | ((old: RowSelectionState) => RowSelectionState),
  ) =>
    setSelection((previous) => {
      const old = previous.scope === selectionScope ? previous.rows : {};
      return { scope: selectionScope, rows: typeof update === "function" ? update(old) : update };
    });
  // The "Invite user" button of the top bar opens the dialog here.
  const location = useLocation();
  const [inviting, setInviting] = useState(
    Boolean((location.state as { invite?: boolean } | null)?.invite),
  );
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const remove = useDeleteUser();
  const resend = useResendInvitation();
  const impersonate = useImpersonate();
  const query = viewQuery(view);
  const roleNames = useMemo(
    () => new Map((roles.data ?? []).map((role) => [role.key, role.name])),
    [roles.data],
  );
  const rolePermissions = useMemo(
    () => new Map((roles.data ?? []).map((role) => [role.key, role.permissions])),
    [roles.data],
  );
  const me = session.status === "signed_in" ? session.me : null;
  const writer = me ? can(me, "users:write") : false;
  const actor = useMemo(
    () => (me ? { id: me.user.id, roleKey: me.user.role, permissions: me.permissions } : null),
    [me],
  );
  const manageable = useCallback(
    (user: User) => actor !== null && canManageUser(actor, { id: user.id, roleKey: user.role }),
    [actor],
  );

  const columns = useMemo(
    () =>
      helper.columns([
        helper.display({
          id: "select",
          enableHiding: false,
          enableSorting: false,
          header: ({ table }) => (
            <Checkbox
              aria-label="Select every user on this page"
              checked={table.getIsAllPageRowsSelected()}
              onChange={(event) => table.toggleAllPageRowsSelected(event.target.checked)}
            />
          ),
          cell: ({ row }) => (
            <Checkbox
              aria-label={`Select ${row.original.name}`}
              disabled={!row.getCanSelect()}
              checked={row.getIsSelected()}
              onChange={(event) => row.toggleSelected(event.target.checked)}
            />
          ),
        }),
        helper.accessor("name", {
          header: "Name",
          enableHiding: false,
          cell: ({ row }) => (
            <span className="flex items-center gap-3">
              <Avatar user={row.original} />
              <span className="font-medium">
                {row.original.name}
                {row.original.id === me?.user.id && (
                  <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                )}
              </span>
            </span>
          ),
        }),
        helper.accessor("email", {
          header: "E-mail",
          cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
        }),
        helper.accessor("role", {
          header: "Role",
          cell: ({ getValue }) => (
            <Badge tone="accent">{roleNames.get(getValue()) ?? getValue()}</Badge>
          ),
        }),
        helper.accessor("status", {
          header: "Status",
          cell: ({ getValue }) => <StatusBadge status={getValue()} />,
        }),
        helper.accessor("twoFactorEnabled", {
          id: "twoFactor",
          header: "Passkeys / 2FA",
          enableSorting: false,
          cell: ({ row }) => {
            const { passkeyCount, twoFactorEnabled } = row.original;
            if (passkeyCount === 0 && !twoFactorEnabled)
              return <Badge tone="warning">Password only</Badge>;
            return (
              <span className="flex flex-wrap gap-1">
                {passkeyCount > 0 && (
                  <Badge tone="success">
                    {passkeyCount} passkey{passkeyCount === 1 ? "" : "s"}
                  </Badge>
                )}
                {twoFactorEnabled && <Badge tone="accent">TOTP</Badge>}
              </span>
            );
          },
        }),
        helper.display({
          id: "permissions",
          header: "Permissions / scope",
          enableSorting: false,
          cell: ({ row }) => {
            const granted = rolePermissions.get(row.original.role) ?? [];
            const shown = granted.slice(0, 3);
            return (
              <span className="block max-w-56 text-xs leading-5 text-muted-foreground">
                {shown.join(", ") || "none"}
                {granted.length > shown.length && (
                  <span title={granted.join(", ")}> +{granted.length - shown.length} more</span>
                )}
              </span>
            );
          },
        }),
        helper.accessor("lastLoginAt", {
          header: "Last sign-in",
          cell: ({ getValue }) => formatDate(getValue(), true),
        }),
        helper.accessor("createdAt", {
          header: "Signed up",
          cell: ({ getValue }) => formatDate(getValue()),
        }),
        helper.display({
          id: "actions",
          enableHiding: false,
          enableSorting: false,
          header: "Quick actions",
          cell: ({ row }) => {
            const user = row.original;
            const canImpersonate =
              me?.canImpersonate && user.status === "active" && manageable(user);
            const startImpersonating = () =>
              impersonate.mutate(user.id, {
                onSuccess: (result) => {
                  startImpersonation(result, getAccessToken());
                  void navigate("/");
                },
                onError: (error) => toast(error.message, "error"),
              });
            return (
              <span className="flex items-center gap-1">
                {canImpersonate && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Impersonate ${user.name}`}
                    onClick={startImpersonating}
                  >
                    Impersonate
                  </Button>
                )}
                {me && can(me, "audit:read") && (
                  <Button variant="ghost" size="sm" asChild>
                    <Link
                      to={`/audit?search=${encodeURIComponent(user.email)}`}
                      aria-label={`Activity of ${user.name}`}
                    >
                      Activity
                    </Link>
                  </Button>
                )}
                {writer && manageable(user) && (
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`Actions for ${user.name}`}>
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        className="z-50 min-w-44 rounded-md border bg-card p-1 shadow-md"
                      >
                        <MenuItem onSelect={() => setEditing(user)}>Edit</MenuItem>
                        {user.status === "invited" && (
                          <MenuItem
                            onSelect={() =>
                              resend.mutate(user.id, {
                                onSuccess: () => toast(`A new invitation went to ${user.email}.`),
                                onError: (error) => toast(error.message, "error"),
                              })
                            }
                          >
                            Send the invitation again
                          </MenuItem>
                        )}
                        {user.status !== "deleted" && (
                          <MenuItem destructive onSelect={() => setDeleting(user)}>
                            Delete
                          </MenuItem>
                        )}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                )}
              </span>
            );
          },
        }),
      ]),
    // The mutation objects change identity on every render; their mutate functions are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me, writer, manageable, roleNames, rolePermissions, navigate],
  );

  const table = useTable({
    features,
    columns,
    data: users.data?.items ?? emptyUsers,
    getRowId: (user) => user.id,
    state: {
      sorting: toSorting(view.sort),
      columnVisibility: { ...columnVisibility, select: writer },
      rowSelection,
    },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(toSorting(view.sort)) : updater;
      setView({ sort: fromSorting(next) });
    },
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    enableRowSelection: (row) => writer && manageable(row.original),
    manualSorting: true,
    enableMultiSort: true,
    maxMultiSortColCount: MAX_SORT_KEYS,
    isMultiSortEvent: (event) => (event as MouseEvent).shiftKey,
  });

  if (!me) return null;
  const selectedIds = Object.keys(rowSelection).filter((id) => rowSelection[id]);
  const total = users.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / view.pageSize));
  const rows = table.getRowModel().rows;
  const visibleCount = table.getVisibleLeafColumns().length;
  const filtered = Boolean(
    view.search || view.role.length || view.status.length || view.createdFrom || view.createdTo,
  );

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <PageHeader
        title="Users"
        description={
          users.data
            ? `${total} user${total === 1 ? "" : "s"}${filtered ? " match the filters" : ""}.`
            : "Everyone with an account."
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={() =>
                void downloadExport(query, "csv").catch((error: Error) =>
                  toast(error.message, "error"),
                )
              }
            >
              <Download aria-hidden /> CSV
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void downloadExport(query, "json").catch((error: Error) =>
                  toast(error.message, "error"),
                )
              }
            >
              <Download aria-hidden /> JSON
            </Button>
            {writer && (
              <>
                <Button variant="outline" asChild>
                  <Link to="/users/import">
                    <FileUp aria-hidden /> Import
                  </Link>
                </Button>
                <Button onClick={() => setInviting(true)}>
                  <UserPlus aria-hidden /> Invite
                </Button>
              </>
            )}
          </>
        }
      />

      <UsersFigures />

      {/* One row that scrolls sideways on a phone; the line under it is a shadow, so it is not clipped. */}
      <nav
        aria-label="User lists"
        className="flex [scrollbar-width:none] gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)]"
      >
        {(
          [
            ["All users", []],
            ["Pending invites", ["invited"]],
            ["Suspended", ["suspended"]],
          ] as const
        ).map(([label, status]) => {
          const current = view.status.join(",") === status.join(",");
          return (
            <button
              key={label}
              type="button"
              aria-current={current ? "page" : undefined}
              onClick={() => setView({ status: [...status] })}
              className={cn(
                "shrink-0 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                current
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          );
        })}
        <Link
          to="/roles"
          className="shrink-0 border-b-2 border-transparent px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
        >
          Role definitions
        </Link>
      </nav>
      <form
        role="search"
        aria-label="Filter users"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => event.preventDefault()}
      >
        <SearchBox value={view.search} onChange={(search) => setView({ search })} />
        <MultiSelectMenu
          label="Role"
          options={(roles.data ?? []).map((role) => ({ value: role.key, label: role.name }))}
          selected={view.role}
          onChange={(role) => setView({ role })}
        />
        <MultiSelectMenu
          label="Status"
          options={userStatuses.map((status) => ({ value: status, label: statusLabels[status] }))}
          selected={view.status}
          onChange={(status) => setView({ status })}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="created-from">Signed up from</Label>
          <Input
            id="created-from"
            type="date"
            value={view.createdFrom}
            max={view.createdTo || undefined}
            onChange={(event) => setView({ createdFrom: event.target.value })}
            className="sm:w-40"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="created-to">to</Label>
          <Input
            id="created-to"
            type="date"
            value={view.createdTo}
            min={view.createdFrom || undefined}
            onChange={(event) => setView({ createdTo: event.target.value })}
            className="sm:w-40"
          />
        </div>
        {filtered && (
          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              setView({ search: "", role: [], status: [], createdFrom: "", createdTo: "" })
            }
          >
            Clear filters
          </Button>
        )}
        <div className="ml-auto">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button variant="outline" type="button">
                <Columns3 aria-hidden /> Columns
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                className="z-50 min-w-44 rounded-md border bg-card p-1 shadow-md"
              >
                {table
                  .getAllLeafColumns()
                  .filter((column) => column.getCanHide())
                  .map((column) => (
                    <DropdownMenu.CheckboxItem
                      key={column.id}
                      checked={column.getIsVisible()}
                      onSelect={(event) => event.preventDefault()}
                      onCheckedChange={(checked) => column.toggleVisibility(checked)}
                      className="flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent"
                    >
                      <span
                        className={cn(
                          "grid size-4 place-items-center rounded border",
                          column.getIsVisible() && "bg-primary text-primary-foreground",
                        )}
                        aria-hidden
                      >
                        {column.getIsVisible() && "✓"}
                      </span>
                      {String(column.columnDef.header)}
                    </DropdownMenu.CheckboxItem>
                  ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </form>

      {writer && selectedIds.length > 0 && (
        <BulkBar
          ids={selectedIds}
          roles={grantableRoles(me, roles.data ?? [])}
          onDone={() => setRowSelection({})}
          query={query}
        />
      )}
      {users.error && <Alert tone="error">{users.error.message}</Alert>}

      <div
        className="relative overflow-x-auto rounded-xl border bg-card"
        role="region"
        aria-label="Users table"
        tabIndex={0}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">
            Users. Click a column header to sort; Shift-click to sort by up to three columns.
          </caption>
          <thead className="border-b bg-muted/50 text-left text-muted-foreground">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const column = header.column;
                  const sorted = column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      className={cn(
                        "px-3 py-2 font-medium whitespace-nowrap",
                        column.id === "select" && "w-10",
                        column.id === "actions" && "w-12",
                      )}
                      aria-sort={
                        column.getCanSort()
                          ? sorted === "asc"
                            ? "ascending"
                            : sorted === "desc"
                              ? "descending"
                              : "none"
                          : undefined
                      }
                    >
                      {column.getCanSort() ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded hover:text-foreground"
                          onClick={column.getToggleSortingHandler()}
                        >
                          <table.FlexRender header={header} />
                          {sorted && (
                            <>
                              {sorted === "asc" ? (
                                <ArrowUp className="size-3.5" aria-hidden />
                              ) : (
                                <ArrowDown className="size-3.5" aria-hidden />
                              )}
                              {view.sort.length > 1 && (
                                <span className="text-[10px] tabular-nums" aria-hidden>
                                  {column.getSortIndex() + 1}
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className={cn(users.isFetching && "opacity-70")}>
            {users.isPending &&
              Array.from({ length: 5 }, (_, index) => (
                <tr key={index} className="border-b last:border-0">
                  <td colSpan={visibleCount} className="px-3 py-3">
                    <span className="block h-4 animate-pulse rounded bg-muted" />
                  </td>
                </tr>
              ))}
            {users.data && rows.length === 0 && (
              <tr>
                <td colSpan={visibleCount} className="px-3 py-10 text-center text-muted-foreground">
                  {filtered
                    ? "No user matches the filters."
                    : "No users yet. Invite the first one."}
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr
                key={row.id}
                className={cn(
                  "border-b last:border-0 hover:bg-muted/40",
                  row.getIsSelected() && "bg-accent/40",
                )}
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={cn(
                      "px-3 py-2 whitespace-nowrap",
                      cell.column.id === "actions" && "py-1 text-right",
                    )}
                  >
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2">
          <Label htmlFor="page-size">Rows per page</Label>
          <Select
            id="page-size"
            className="h-8 w-20"
            value={view.pageSize}
            onChange={(event) =>
              setView({ pageSize: Number(event.target.value) as UsersView["pageSize"] })
            }
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <span aria-live="polite">
            Page {Math.min(view.page, pages)} of {pages}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous page"
            disabled={view.page <= 1}
            onClick={() => setView({ page: view.page - 1 })}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next page"
            disabled={view.page >= pages}
            onClick={() => setView({ page: view.page + 1 })}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </nav>

      {inviting && roles.data && (
        <InviteDialog open onOpenChange={setInviting} me={me} roles={roles.data} />
      )}
      {editing && roles.data && (
        <EditUserDialog
          user={editing}
          onClose={() => setEditing(null)}
          me={me}
          roles={roles.data}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          description="They are signed out and cannot sign in. The record stays in the audit log and can be restored from the Deleted filter."
          action="Delete"
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(deleting.id, {
              onSuccess: () => {
                toast(`${deleting.name} was deleted.`);
                setDeleting(null);
              },
              onError: (error) => toast(error.message, "error"),
            })
          }
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function MenuItem({
  children,
  onSelect,
  destructive,
}: {
  children: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
}) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      className={cn(
        "cursor-default rounded-sm px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent",
        destructive && "text-destructive",
      )}
    >
      {children}
    </DropdownMenu.Item>
  );
}
