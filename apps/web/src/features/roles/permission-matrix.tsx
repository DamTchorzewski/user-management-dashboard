import {
  crudActions,
  type MatrixCell,
  matrixResourceLabels,
  matrixResources,
  type Permission,
  permissionMatrix,
  type RoleInfo,
  SUPERADMIN,
} from "@umd/schemas";
import { Check, Lock, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

const actionLetters = { create: "C", read: "R", update: "U", delete: "D" } as const;

/** The columns of the matrix: every resource × action that exists. */
const columns = matrixResources.flatMap((resource) =>
  crudActions.flatMap((action) => {
    const permission = permissionMatrix[resource][action];
    return permission ? [{ resource, action, permission }] : [];
  }),
);

function held(role: RoleInfo, permission: Permission): boolean {
  return role.key === SUPERADMIN || role.permissions.includes(permission);
}

/**
 * Roles × resources × create/read/update/delete. A cell is a view of the permission that grants it: cells that share
 * a permission change together. Custom roles are editable by someone with `roles:manage` for permissions they hold.
 */
export function PermissionMatrix({
  roles,
  editable,
  editorHolds,
  highlight,
  onToggle,
  pending,
}: {
  roles: RoleInfo[];
  editable: boolean;
  editorHolds: Permission[];
  highlight?: string | null;
  onToggle: (role: RoleInfo, permission: Permission, grant: boolean) => void;
  pending: boolean;
}) {
  return (
    <div
      className="relative overflow-x-auto rounded-xl border bg-card"
      role="region"
      aria-label="Permission matrix"
      tabIndex={0}
    >
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          Permission matrix: what each role may create, read, update and delete.
        </caption>
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            <th scope="col" rowSpan={2} className="px-4 py-2 text-left font-medium">
              Role
            </th>
            {matrixResources.map((resource) => {
              const span = crudActions.filter(
                (action) => permissionMatrix[resource][action],
              ).length;
              return (
                <th
                  key={resource}
                  scope="colgroup"
                  colSpan={span}
                  className="border-l px-2 pt-2 text-center font-medium text-foreground"
                >
                  {matrixResourceLabels[resource]}
                </th>
              );
            })}
          </tr>
          <tr>
            {columns.map((column, index) => (
              <th
                key={`${column.resource}-${column.action}`}
                scope="col"
                className={cn(
                  "px-2 pb-2 text-center text-xs font-medium",
                  (index === 0 || columns[index - 1]!.resource !== column.resource) && "border-l",
                )}
              >
                <abbr title={`${column.action} (${column.permission})`} className="no-underline">
                  {actionLetters[column.action]}
                </abbr>
                <span className="sr-only"> {column.action}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {roles.map((role) => {
            const canEdit = editable && !role.builtIn;
            return (
              <tr
                key={role.key}
                className={cn("border-t", highlight === role.key && "bg-primary/10")}
                aria-current={highlight === role.key ? "true" : undefined}
              >
                <th scope="row" className="px-4 py-2 text-left font-medium whitespace-nowrap">
                  <span className="flex items-center gap-1.5">
                    {role.name}
                    {role.builtIn && (
                      <Lock
                        className="size-3 text-muted-foreground"
                        aria-label="Built-in, read-only"
                      />
                    )}
                  </span>
                </th>
                {columns.map((column, index) => {
                  const allowed = held(role, column.permission);
                  const label = `${role.name}: ${column.action} ${matrixResourceLabels[column.resource].toLowerCase()} (${column.permission})`;
                  const border =
                    (index === 0 || columns[index - 1]!.resource !== column.resource) && "border-l";
                  if (canEdit) {
                    return (
                      <td
                        key={`${column.resource}-${column.action}`}
                        className={cn("px-2 py-1.5 text-center", border)}
                      >
                        <input
                          type="checkbox"
                          className="size-4 cursor-pointer accent-primary disabled:cursor-not-allowed"
                          aria-label={label}
                          checked={allowed}
                          disabled={pending || !editorHolds.includes(column.permission)}
                          onChange={(event) =>
                            onToggle(role, column.permission, event.target.checked)
                          }
                        />
                      </td>
                    );
                  }
                  return (
                    <td
                      key={`${column.resource}-${column.action}`}
                      className={cn("px-2 py-1.5 text-center", border)}
                    >
                      {allowed ? (
                        <Check
                          className="mx-auto size-4 text-success"
                          aria-label={`${label}: allowed`}
                        />
                      ) : (
                        <Minus
                          className="mx-auto size-4 text-muted-foreground/60"
                          aria-label={`${label}: not allowed`}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One row of the matrix for a simulation: allowed cells only, grouped by resource. */
export function MatrixSummary({ cells }: { cells: MatrixCell[] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {matrixResources.map((resource) => {
        const own = cells.filter((cell) => cell.resource === resource);
        return (
          <div key={resource} className="rounded-lg border bg-background/40 p-3">
            <dt className="text-sm font-medium">{matrixResourceLabels[resource]}</dt>
            <dd className="mt-2 flex flex-wrap gap-1.5">
              {own.map((cell) => (
                <span
                  key={cell.action}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs",
                    cell.allowed
                      ? "border-success/40 bg-success/10 text-success"
                      : "border-border text-muted-foreground line-through",
                  )}
                >
                  {cell.allowed ? (
                    <Check className="size-3" aria-hidden />
                  ) : (
                    <Minus className="size-3" aria-hidden />
                  )}
                  {cell.action}
                  <span className="sr-only">{cell.allowed ? " allowed" : " not allowed"}</span>
                </span>
              ))}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
