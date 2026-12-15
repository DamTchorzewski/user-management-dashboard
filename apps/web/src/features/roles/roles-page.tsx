import {
  type Permission,
  permissionLabels,
  permissions,
  type RoleInfo,
  roleSchema,
  simulationSchema,
} from "@umd/schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "@/components/ui/toast";
import { can, useSession } from "@/features/auth/session";
import { ConfirmDialog } from "@/features/users/user-dialogs";
import { useRoles } from "@/features/users/use-users";
import { api, ApiError, apiGet, apiSend } from "@/lib/api";
import { PermissionMatrix } from "./permission-matrix";
import { SimulatePanel, useSimulatedUser } from "./simulate-panel";

function RoleDialog({
  role,
  held,
  onClose,
}: {
  role: RoleInfo | null;
  held: Permission[];
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [name, setName] = useState(role?.name ?? "");
  const [key, setKey] = useState(role?.key ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [chosen, setChosen] = useState<Permission[]>(role?.permissions ?? ["users:read"]);
  const save = useMutation({
    mutationFn: () =>
      role
        ? api(`/roles/${role.key}`, roleSchema, {
            method: "PATCH",
            body: { name, description, permissions: chosen },
          })
        : api("/roles", roleSchema, {
            method: "POST",
            body: { key, name, description, permissions: chosen },
          }),
    onSuccess: (saved) => {
      void client.invalidateQueries({ queryKey: ["roles"] });
      toast(`Role ${saved.name} saved.`);
      onClose();
    },
  });
  const error = (path: string) =>
    save.error instanceof ApiError
      ? save.error.fieldErrors.find((item) => item.path === path)?.message
      : undefined;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={role ? `Edit ${role.name}` : "New role"}
      description="A role can only hold permissions you hold yourself."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {save.error && <Alert tone="error">{save.error.message}</Alert>}
        <Field id="role-name" label="Name" error={error("name")}>
          {(aria) => (
            <Input
              {...aria}
              value={name}
              required
              onChange={(event) => {
                setName(event.target.value);
                if (!role)
                  setKey(
                    event.target.value
                      .toLowerCase()
                      .trim()
                      .replace(/[^a-z0-9]+/g, "-")
                      .replace(/^-|-$/g, ""),
                  );
              }}
            />
          )}
        </Field>
        {!role && (
          <Field
            id="role-key"
            label="Key"
            hint="Used by the API and in CSV files; cannot change later."
            error={error("key")}
          >
            {(aria) => (
              <Input
                {...aria}
                value={key}
                required
                onChange={(event) => setKey(event.target.value)}
              />
            )}
          </Field>
        )}
        <Field id="role-description" label="Description" error={error("description")}>
          {(aria) => (
            <Input
              {...aria}
              value={description}
              maxLength={200}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Permissions</legend>
          {permissions.map((permission) => (
            <label key={permission} className="flex items-start gap-2 text-sm">
              <Checkbox
                className="mt-0.5"
                disabled={!held.includes(permission)}
                checked={chosen.includes(permission)}
                onChange={(event) =>
                  setChosen(
                    event.target.checked
                      ? [...chosen, permission]
                      : chosen.filter((item) => item !== permission),
                  )
                }
              />
              <span>
                <code className="text-xs">{permission}</code>
                <span className="block text-muted-foreground">{permissionLabels[permission]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function RolesPage() {
  const session = useSession();
  const roles = useRoles();
  const client = useQueryClient();
  const [editing, setEditing] = useState<RoleInfo | "new" | null>(null);
  const [deleting, setDeleting] = useState<RoleInfo | null>(null);
  const [simulated] = useSimulatedUser();
  const simulation = useQuery({
    queryKey: ["roles", "simulate", simulated],
    queryFn: () => apiGet(`/roles/simulate/${simulated}`, simulationSchema),
    enabled: Boolean(simulated),
  });
  const remove = useMutation({
    mutationFn: (key: string) => apiSend(`/roles/${key}`, { method: "DELETE" }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["roles"] }),
  });
  const toggle = useMutation({
    mutationFn: ({
      role,
      permission,
      grant,
    }: {
      role: RoleInfo;
      permission: Permission;
      grant: boolean;
    }) =>
      api(`/roles/${role.key}`, roleSchema, {
        method: "PATCH",
        body: {
          permissions: grant
            ? [...role.permissions, permission]
            : role.permissions.filter((item) => item !== permission),
        },
      }),
    onSuccess: (saved, { permission, grant }) => {
      toast(`${saved.name} ${grant ? "now holds" : "no longer holds"} ${permission}.`);
      void client.invalidateQueries({ queryKey: ["roles"] });
    },
    onError: (error) => toast(error.message, "error"),
  });
  if (session.status !== "signed_in") return null;
  const { me } = session;
  const manager = can(me, "roles:manage");
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <PageHeader
        title="Role matrix"
        description="What each role may create, read, update and delete. The four built-in roles are fixed; add your own for anything in between."
        actions={
          manager && (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden /> New role
            </Button>
          )
        }
      />
      {roles.error && <Alert tone="error">{roles.error.message}</Alert>}
      {roles.data && (
        <PermissionMatrix
          roles={roles.data}
          editable={manager}
          editorHolds={me.permissions}
          highlight={simulation.data?.user.role}
          pending={toggle.isPending}
          onToggle={(role, permission, grant) => toggle.mutate({ role, permission, grant })}
        />
      )}
      <p className="text-xs text-muted-foreground">
        C, R, U, D: create, read, update, delete. Cells that share a permission change together:{" "}
        <code>users:write</code> covers creating, editing and deleting users. You can only grant
        permissions you hold.
      </p>
      {manager && <SimulatePanel />}
      <h2 className="mt-2 text-lg font-semibold">Role definitions</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {roles.data?.map((role) => (
          <Card key={role.key} className="flex flex-col gap-3 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 font-semibold">
                  {role.name}
                  {role.builtIn && (
                    <Lock className="size-3.5 text-muted-foreground" aria-label="Built-in" />
                  )}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {role.description || "No description."}
                </p>
              </div>
              <Badge>
                {role.userCount} user{role.userCount === 1 ? "" : "s"}
              </Badge>
            </div>
            <ul className="flex flex-wrap gap-1.5" aria-label={`Permissions of ${role.name}`}>
              {role.permissions.length === 0 && (
                <li className="text-sm text-muted-foreground">No permissions</li>
              )}
              {role.permissions.map((permission) => (
                <li key={permission}>
                  <Badge tone="accent" title={permissionLabels[permission]}>
                    {permission}
                  </Badge>
                </li>
              ))}
            </ul>
            {manager && !role.builtIn && role.key !== me.user.role && (
              <div className="mt-auto flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing(role)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive"
                  onClick={() => setDeleting(role)}
                >
                  Delete
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>
      {editing && (
        <RoleDialog
          role={editing === "new" ? null : editing}
          held={me.permissions}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete the role ${deleting.name}?`}
          description="Only a role that nobody holds can be deleted."
          action="Delete"
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(deleting.key, {
              onSuccess: () => (toast(`Role ${deleting.name} deleted.`), setDeleting(null)),
              onError: (error) => (toast(error.message, "error"), setDeleting(null)),
            })
          }
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
