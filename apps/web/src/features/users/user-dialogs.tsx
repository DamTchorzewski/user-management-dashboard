import { canGrantRole, type Me, type RoleInfo, type User } from "@umd/schemas";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { useCreateUser, useUpdateUser } from "./use-users";

export function grantableRoles(me: Me, roles: RoleInfo[]): RoleInfo[] {
  const actor = { id: me.user.id, roleKey: me.user.role, permissions: me.permissions };
  return roles.filter((role) => canGrantRole(actor, role.key, role.permissions));
}

function fieldError(error: unknown, path: string) {
  return error instanceof ApiError
    ? error.fieldErrors.find((item) => item.path === path)?.message
    : undefined;
}

export function InviteDialog({
  open,
  onOpenChange,
  me,
  roles,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  me: Me;
  roles: RoleInfo[];
}) {
  const create = useCreateUser();
  const options = grantableRoles(me, roles);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Invite a user"
      description="They get an e-mail with a link that works for 24 hours."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          create.mutate(
            {
              email: String(form.get("email")),
              name: String(form.get("name")),
              role: String(form.get("role")),
            },
            {
              onSuccess: (user) => {
                toast(`Invitation sent to ${user.email}.`);
                onOpenChange(false);
              },
            },
          );
        }}
      >
        {create.error && !(create.error instanceof ApiError && create.error.fieldErrors.length) && (
          <Alert tone="error">{create.error.message}</Alert>
        )}
        <Field id="invite-email" label="E-mail" error={fieldError(create.error, "email")}>
          {(aria) => <Input {...aria} name="email" type="email" required autoFocus />}
        </Field>
        <Field id="invite-name" label="Name" error={fieldError(create.error, "name")}>
          {(aria) => <Input {...aria} name="name" required maxLength={100} />}
        </Field>
        <Field id="invite-role" label="Role">
          {(aria) => (
            <Select
              {...aria}
              name="role"
              defaultValue={
                options.some((role) => role.key === "viewer") ? "viewer" : options[0]?.key
              }
            >
              {options.map((role) => (
                <option key={role.key} value={role.key}>
                  {role.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={create.isPending}>
            Send the invitation
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function EditUserDialog({
  user,
  onClose,
  me,
  roles,
}: {
  user: User;
  onClose: () => void;
  me: Me;
  roles: RoleInfo[];
}) {
  const update = useUpdateUser();
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [status, setStatus] = useState(user.status);
  const options = grantableRoles(me, roles);
  if (!options.some((option) => option.key === user.role)) {
    const current = roles.find((option) => option.key === user.role);
    if (current) options.unshift(current);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Edit ${user.name}`}
      description={user.email}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const change = {
            ...(name !== user.name && { name }),
            ...(role !== user.role && { role }),
            ...(status !== user.status &&
              (status === "active" || status === "suspended") && { status }),
          };
          if (Object.keys(change).length === 0) return onClose();
          update.mutate(
            { id: user.id, ...change },
            { onSuccess: () => (toast("Saved."), onClose()) },
          );
        }}
      >
        {update.error && <Alert tone="error">{update.error.message}</Alert>}
        <Field id="edit-name" label="Name" error={fieldError(update.error, "name")}>
          {(aria) => (
            <Input
              {...aria}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
            />
          )}
        </Field>
        <Field id="edit-role" label="Role">
          {(aria) => (
            <Select {...aria} value={role} onChange={(event) => setRole(event.target.value)}>
              {options.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {user.status !== "invited" && (
          <Field
            id="edit-status"
            label="Status"
            hint="A suspended user is signed out and cannot sign in."
          >
            {(aria) => (
              <Select
                {...aria}
                value={status}
                onChange={(event) => setStatus(event.target.value as User["status"])}
              >
                {user.status === "deleted" && <option value="deleted">Deleted</option>}
                <option value="active">
                  {user.status === "deleted" ? "Restore as active" : "Active"}
                </option>
                <option value="suspended">Suspended</option>
              </Select>
            )}
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={update.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ConfirmDialog({
  title,
  description,
  action,
  onConfirm,
  onClose,
  pending,
}: {
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
  pending?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={description}
    >
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          className="bg-destructive text-white hover:bg-destructive/90"
          onClick={onConfirm}
          disabled={pending}
        >
          {action}
        </Button>
      </div>
    </Dialog>
  );
}
