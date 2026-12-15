import { simulationSchema, userPageSchema } from "@umd/schemas";
import { useQuery } from "@tanstack/react-query";
import { Eye, KeyRound, X } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatWhen } from "@/features/account/helpers";
import { api, apiGet, queryString } from "@/lib/api";
import { MatrixSummary } from "./permission-matrix";

/** The simulated user's id, kept in the URL (`?simulate=`) so a simulation can be shared. */
export function useSimulatedUser() {
  return useQueryState(
    "simulate",
    parseAsString.withDefault("").withOptions({ history: "replace" }),
  );
}

/** "Simulate as user X": what one user, and each of their live keys, may do right now. */
export function SimulatePanel() {
  const [userId, setUserId] = useSimulatedUser();
  const [search, setSearch] = useState("");
  const matches = useQuery({
    queryKey: ["users", "simulate-search", search],
    queryFn: () => api(`/users${queryString({ search, pageSize: 6 })}`, userPageSchema),
    enabled: search.trim().length >= 2,
  });
  const simulation = useQuery({
    queryKey: ["roles", "simulate", userId],
    queryFn: () => apiGet(`/roles/simulate/${userId}`, simulationSchema),
    enabled: Boolean(userId),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Eye className="size-4" aria-hidden /> Simulate as a user
        </CardTitle>
        <CardDescription>
          See exactly what one person may do with their role, and what each of their API keys keeps.
          Nothing is changed.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="simulate-search">Find a user</Label>
          <Input
            id="simulate-search"
            type="search"
            placeholder="Name or e-mail"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="sm:w-80"
            aria-describedby="simulate-hint"
          />
          <p id="simulate-hint" className="text-xs text-muted-foreground">
            Type at least two characters.
          </p>
        </div>
        {matches.data && matches.data.items.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Matching users">
            {matches.data.items.map((user) => (
              <li key={user.id}>
                <Button
                  size="sm"
                  variant={user.id === userId ? "default" : "outline"}
                  aria-pressed={user.id === userId}
                  onClick={() => void setUserId(user.id)}
                >
                  {user.name} · {user.email}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {matches.data?.items.length === 0 && (
          <p className="text-sm text-muted-foreground">No user matches.</p>
        )}
        {simulation.isError && <Alert tone="error">{simulation.error.message}</Alert>}
        {simulation.data && (
          <section aria-live="polite" className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{simulation.data.user.name}</h3>
              <span className="text-sm text-muted-foreground">{simulation.data.user.email}</span>
              <Badge tone="accent">{simulation.data.user.roleName}</Badge>
              <Badge tone={simulation.data.canSignIn ? "success" : "danger"}>
                {simulation.data.user.status}
              </Badge>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                onClick={() => void setUserId(null)}
              >
                <X aria-hidden /> End simulation
              </Button>
            </div>
            {!simulation.data.canSignIn && (
              <Alert tone="warning">
                This user cannot sign in, so they may do nothing, and their keys do not work.
              </Alert>
            )}
            <MatrixSummary cells={simulation.data.matrix} />
            <p className="text-sm text-muted-foreground">
              {simulation.data.canImpersonate
                ? "May impersonate other users and manage SuperAdmins."
                : "Cannot impersonate anyone or change a SuperAdmin."}
            </p>
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
                <KeyRound className="size-4" aria-hidden /> Live API keys
              </h4>
              {simulation.data.tokens.length === 0 ? (
                <p className="text-sm text-muted-foreground">None.</p>
              ) : (
                <ul className="flex flex-col gap-1.5 text-sm">
                  {simulation.data.tokens.map((token) => (
                    <li key={token.id} className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{token.name}</span>
                      <code className="text-xs text-muted-foreground">{token.prefix}…</code>
                      {token.permissions.length === 0 ? (
                        <Badge tone="neutral">no effective scope</Badge>
                      ) : (
                        token.permissions.map((permission) => (
                          <Badge key={permission} tone="accent">
                            {permission}
                          </Badge>
                        ))
                      )}
                      <span className="text-xs text-muted-foreground">
                        {token.expiresAt
                          ? `expires ${formatWhen(token.expiresAt)}`
                          : "never expires"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
