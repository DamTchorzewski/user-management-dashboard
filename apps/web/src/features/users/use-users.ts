import {
  type BulkAction,
  bulkResultSchema,
  type CreateUser,
  importReportSchema,
  type ListUsersQuery,
  roleListSchema,
  sessionTokenSchema,
  type SortKey,
  type UpdateUser,
  userPageSchema,
  userSchema,
  type UserSortField,
  userSortFields,
  userStatuses,
  type UserStatus,
} from "@umd/schemas";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createParser,
  parseAsArrayOf,
  parseAsInteger,
  parseAsNumberLiteral,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs";
import { api, apiFetch, apiSend, queryString } from "@/lib/api";

/** The table state, kept in the URL (nuqs), so a filtered view can be shared and survives a reload. */
export interface UsersView {
  page: number;
  pageSize: (typeof PAGE_SIZES)[number];
  sort: SortKey<UserSortField>[];
  search: string;
  role: string[];
  status: UserStatus[];
  createdFrom: string;
  createdTo: string;
}

export const PAGE_SIZES = [10, 20, 50, 100] as const;
export const MAX_SORT_KEYS = 3;
const DEFAULT_SORT = "createdAt:desc";

/** `name:asc,createdAt:desc` to sort keys; unknown fields and repeats are dropped, at most three. */
export function parseSort(value: string | null): SortKey<UserSortField>[] {
  const keys: SortKey<UserSortField>[] = [];
  for (const part of (value || DEFAULT_SORT).split(",")) {
    const [field, order = "asc"] = part.split(":");
    if (userSortFields.includes(field as UserSortField) && (order === "asc" || order === "desc")) {
      if (!keys.some((key) => key.field === field)) {
        keys.push({ field: field as UserSortField, order });
      }
    }
  }
  return keys.slice(0, MAX_SORT_KEYS);
}

export function formatSort(sort: SortKey<UserSortField>[]): string {
  return sort.map((key) => `${key.field}:${key.order}`).join(",");
}

/** A `YYYY-MM-DD` date kept as text; anything else is dropped. */
const parseAsIsoDate = createParser({
  parse: (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null),
  serialize: (value: string) => value,
});

const sortParser = createParser({
  parse: (value) => parseSort(value),
  serialize: formatSort,
  eq: (a, b) => formatSort(a) === formatSort(b),
}).withDefault(parseSort(DEFAULT_SORT));

/** URL parameters of the users table; a value equal to its default is left out of the URL. */
export const usersViewParsers = {
  page: parseAsInteger.withDefault(1),
  pageSize: parseAsNumberLiteral(PAGE_SIZES).withDefault(20),
  sort: sortParser,
  search: parseAsString.withDefault(""),
  role: parseAsArrayOf(parseAsString).withDefault([]),
  status: parseAsArrayOf(parseAsStringLiteral(userStatuses)).withDefault([]),
  createdFrom: parseAsIsoDate.withDefault(""),
  createdTo: parseAsIsoDate.withDefault(""),
};

export function useUsersView(): [UsersView, (change: Partial<UsersView>) => void] {
  const [state, setState] = useQueryStates(usersViewParsers, { history: "replace" });
  const view: UsersView = { ...state, page: Math.max(1, state.page) };
  // A new filter or sort starts again from the first page.
  const update = (change: Partial<UsersView>) =>
    void setState({ ...change, ...(!("page" in change) && { page: null }) });
  return [view, update];
}

/** The query string of the API for a view (also used by the export). */
export function viewQuery(
  view: UsersView,
  extra: Record<string, string | number | undefined> = {},
): string {
  return queryString({
    search: view.search || undefined,
    role: view.role.join(",") || undefined,
    status: view.status.join(",") || undefined,
    createdFrom: view.createdFrom || undefined,
    createdTo: view.createdTo || undefined,
    sort: formatSort(view.sort) || undefined,
    ...extra,
  });
}

export function useUsers(view: UsersView) {
  return useQuery({
    queryKey: ["users", view],
    queryFn: () =>
      api(`/users${viewQuery(view, { page: view.page, pageSize: view.pageSize })}`, userPageSchema),
    placeholderData: keepPreviousData,
  });
}

export function useRoles() {
  return useQuery({
    queryKey: ["roles"],
    queryFn: () => api("/roles", roleListSchema),
    staleTime: 60_000,
  });
}

function useInvalidate() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ["users"] });
    void client.invalidateQueries({ queryKey: ["roles"] });
    void client.invalidateQueries({ queryKey: ["stats"] });
  };
}

export function useCreateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateUser) => api("/users", userSchema, { method: "POST", body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateUser & { id: string }) =>
      api(`/users/${id}`, userSchema, { method: "PATCH", body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => apiSend(`/users/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}

export function useResendInvitation() {
  return useMutation({
    mutationFn: (id: string) => apiSend(`/users/${id}/invitation`, { method: "POST" }),
  });
}

export function useBulkAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: BulkAction) =>
      api("/users/bulk", bulkResultSchema, { method: "POST", body: input }),
    onSuccess: invalidate,
  });
}

export function useImpersonate() {
  return useMutation({
    mutationFn: (id: string) =>
      api(`/users/${id}/impersonate`, sessionTokenSchema, { method: "POST" }),
  });
}

export function useImport() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      csv,
      sendInvitations,
      commit,
    }: {
      csv: string;
      sendInvitations: boolean;
      commit: boolean;
    }) =>
      api(commit ? "/users/import" : "/users/import/preview", importReportSchema, {
        method: "POST",
        body: { csv, sendInvitations },
      }),
    onSuccess: (report) => {
      if (report.committed) invalidate();
    },
  });
}

/** Downloads the export through the API (it needs the access token, so not a plain link). */
export async function downloadExport(query: string, format: "csv" | "json"): Promise<void> {
  const response = await apiFetch(`/users/export${query}${query ? "&" : "?"}format=${format}`);
  const blob = await response.blob();
  const name =
    /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ??
    `users.${format}`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export type { ListUsersQuery };
