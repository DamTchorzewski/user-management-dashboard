import { expect, type Page, type Route } from "@playwright/test";

/** Every signed-in page of the app, for the smoke and accessibility runs. */
export const ROUTES = [
  { path: "/", heading: "Overview" },
  { path: "/users", heading: "Users" },
  { path: "/users/import", heading: "Import users" },
  { path: "/roles", heading: "Role matrix" },
  { path: "/audit", heading: "Audit log" },
  { path: "/integrations", heading: "API keys & webhooks" },
  { path: "/account", heading: "Account" },
] as const;

/** Signed-out pages. */
export const GUEST_ROUTES = [
  { path: "/sign-in", heading: "Sign in" },
  { path: "/forgot-password", heading: "Reset your password" },
] as const;

export const HEALTH = { status: "ok", version: "0.1.0", uptimeSeconds: 125 } as const;

const iso = (days: number) => new Date(Date.UTC(2026, 11, 14) - days * 86_400_000).toISOString();

const ALL = ["users:read", "users:write", "audit:read", "roles:manage", "webhooks:manage"];

function user(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    email: `person${index}@example.com`,
    name: `Person ${index}`,
    role: index % 3 === 0 ? "manager" : "viewer",
    status: index % 5 === 0 ? "invited" : "active",
    twoFactorEnabled: index % 4 === 0,
    passkeyCount: index % 3 === 1 ? 1 : 0,
    lastLoginAt: index % 5 === 0 ? null : iso(index),
    createdAt: iso(index * 2),
    updatedAt: iso(index),
    ...overrides,
  };
}

export const ME_USER = user(1, {
  email: "admin@example.com",
  name: "Ada Admin",
  role: "superadmin",
});

export function me(overrides: Record<string, unknown> = {}) {
  return {
    user: ME_USER,
    roleName: "SuperAdmin",
    permissions: ALL,
    canImpersonate: true,
    impersonator: null,
    ...overrides,
  };
}

export const ROLES = [
  {
    key: "superadmin",
    name: "SuperAdmin",
    description: "Everything.",
    permissions: ALL,
    builtIn: true,
    userCount: 1,
    createdAt: iso(90),
  },
  {
    key: "admin",
    name: "Admin",
    description: "Manages users.",
    permissions: ALL,
    builtIn: true,
    userCount: 0,
    createdAt: iso(90),
  },
  {
    key: "manager",
    name: "Manager",
    description: "Edits users.",
    permissions: ["users:read", "users:write"],
    builtIn: true,
    userCount: 4,
    createdAt: iso(90),
  },
  {
    key: "viewer",
    name: "Viewer",
    description: "Sees users.",
    permissions: ["users:read"],
    builtIn: true,
    userCount: 8,
    createdAt: iso(90),
  },
  {
    key: "support",
    name: "Support",
    description: "",
    permissions: ["users:read", "audit:read"],
    builtIn: false,
    userCount: 0,
    createdAt: iso(10),
  },
];

export const USERS = [ME_USER, ...Array.from({ length: 11 }, (_, index) => user(index + 2))];

const STATS = {
  users: { total: 12, active: 9, invited: 3, suspended: 0, activeLast30Days: 8 },
  signups: {
    last30Days: 6,
    previous30Days: 4,
    daily: Array.from({ length: 30 }, (_, index) => ({
      date: iso(29 - index).slice(0, 10),
      count: index % 7 === 0 ? 2 : 0,
    })),
  },
  roles: ROLES.map((role) => ({ key: role.key, name: role.name, count: role.userCount })),
  security: { activeUsers: 9, twoFactorUsers: 3, passkeyUsers: 4, protectedUsers: 6 },
  audit: {
    last24Hours: 31,
    hourly: Array.from({ length: 24 }, (_, index) => ({
      hour: new Date(Date.UTC(2026, 11, 14, index)).toISOString(),
      count: (index * 7) % 5,
    })),
  },
  failedLogins: {
    last24Hours: 2,
    recent: [
      {
        email: "person3@example.com",
        ip: "203.0.113.9",
        reason: "wrong_password",
        createdAt: iso(0),
      },
    ],
  },
};

const AUDIT = {
  items: [
    {
      id: "10000000-0000-4000-8000-000000000001",
      createdAt: iso(0),
      action: "user.updated",
      actor: { id: ME_USER.id, name: ME_USER.name, email: ME_USER.email },
      impersonator: null,
      resourceType: "user",
      resourceId: USERS[2]!.id,
      resourceLabel: USERS[2]!.email,
      ip: "203.0.113.1",
      userAgent: "Mozilla/5.0",
      before: { role: "viewer" },
      after: { role: "manager" },
      diff: [{ field: "role", before: "viewer", after: "manager" }],
    },
  ],
  total: 1,
  page: 1,
  pageSize: 25,
};

const TOKENS = [
  {
    id: "30000000-0000-4000-8000-000000000001",
    name: "Nightly export",
    prefix: "umd_pat_a1b2c3",
    scopes: ["users:read"],
    expiresAt: iso(-20),
    lastUsedAt: iso(0),
    createdAt: iso(10),
    uses30Days: 42,
  },
];

const PASSKEYS = [
  {
    id: "50000000-0000-4000-8000-000000000001",
    name: "Work laptop",
    deviceType: "multiDevice",
    backedUp: true,
    transports: ["internal"],
    createdAt: iso(5),
    lastUsedAt: iso(0),
  },
];

const WEBHOOKS = [
  {
    id: "60000000-0000-4000-8000-000000000001",
    url: "https://hooks.example.com/users",
    description: "CRM sync",
    events: ["user.created", "user.updated"],
    active: true,
    secretPrefix: "whsec_AbCdEf",
    createdAt: iso(3),
    lastDelivery: { status: "succeeded", createdAt: iso(0) },
  },
];

const DELIVERIES = [
  {
    id: "70000000-0000-4000-8000-000000000001",
    event: "user.created",
    status: "failed",
    attempts: 6,
    responseStatus: 500,
    responseBody: "Internal error",
    error: "The receiver answered 500.",
    durationMs: 120,
    payload: { event: "user.created", resource: { type: "user", label: "person4@example.com" } },
    createdAt: iso(1),
    nextAttemptAt: null,
    deliveredAt: null,
  },
];

const SIMULATION = {
  user: {
    id: "00000000-0000-4000-8000-000000000004",
    name: "Person 4",
    email: "person4@example.com",
    role: "manager",
    roleName: "Manager",
    status: "active",
  },
  canSignIn: true,
  permissions: ["users:read", "users:write"],
  matrix: [
    { resource: "users", action: "create", permission: "users:write", allowed: true },
    { resource: "users", action: "read", permission: "users:read", allowed: true },
    { resource: "users", action: "update", permission: "users:write", allowed: true },
    { resource: "users", action: "delete", permission: "users:write", allowed: true },
    { resource: "roles", action: "create", permission: "roles:manage", allowed: false },
    { resource: "roles", action: "read", permission: "users:read", allowed: true },
    { resource: "roles", action: "update", permission: "roles:manage", allowed: false },
    { resource: "roles", action: "delete", permission: "roles:manage", allowed: false },
    { resource: "audit", action: "read", permission: "audit:read", allowed: false },
    { resource: "webhooks", action: "create", permission: "webhooks:manage", allowed: false },
    { resource: "webhooks", action: "read", permission: "webhooks:manage", allowed: false },
    { resource: "webhooks", action: "update", permission: "webhooks:manage", allowed: false },
    { resource: "webhooks", action: "delete", permission: "webhooks:manage", allowed: false },
  ],
  canImpersonate: false,
  managesSuperAdmins: false,
  tokens: [],
};

export interface MockOptions {
  signedIn?: boolean;
  me?: ReturnType<typeof me>;
  /** Every request to /api/users (the list), for assertions on the query string. */
  usersRequests?: URL[];
}

/** Answers the API from fixtures: no server, no network, no secret. */
export async function mockApi(page: Page, options: MockOptions = {}): Promise<void> {
  const signedIn = options.signedIn ?? true;
  const session = {
    status: "signed_in",
    accessToken: "test-token",
    expiresIn: 900,
    me: options.me ?? me(),
  };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, json: body });
  // Playwright tries the most recently added route first: the catch-all goes in first.
  await page.route("**/api/**", (route) =>
    json(route, { statusCode: 404, message: "Not mocked" }, 404),
  );
  await page.route("**/api/health", (route) => json(route, HEALTH));
  await page.route("**/api/auth/refresh", (route) =>
    signedIn
      ? json(route, session)
      : json(route, { statusCode: 401, message: "Sign in first." }, 401),
  );
  await page.route("**/api/auth/login", (route) => json(route, session));
  await page.route("**/api/auth/logout", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/auth/password-strength", (route) =>
    json(route, { score: 4, acceptable: true, warning: null, suggestions: [] }),
  );
  await page.route("**/api/stats/overview", (route) => json(route, STATS));
  await page.route("**/api/roles", (route) => json(route, ROLES));
  await page.route("**/api/audit?**", (route) => json(route, AUDIT));
  await page.route("**/api/audit", (route) => json(route, AUDIT));
  await page.route("**/api/account/sessions", (route) =>
    json(route, [
      {
        id: "20000000-0000-4000-8000-000000000001",
        device: "Chrome on Windows",
        userAgent: "Mozilla/5.0",
        ip: "203.0.113.1",
        createdAt: iso(2),
        lastUsedAt: iso(0),
        expiresAt: iso(-14),
        current: true,
      },
    ]),
  );
  await page.route("**/api/account/tokens", (route) => json(route, TOKENS));
  await page.route("**/api/account/tokens/*/uses", (route) =>
    json(route, [
      {
        id: "40000000-0000-4000-8000-000000000001",
        createdAt: iso(0),
        method: "GET",
        path: "/api/users",
        status: 200,
        ip: "203.0.113.7",
      },
    ]),
  );
  await page.route("**/api/account/passkeys", (route) => json(route, PASSKEYS));
  await page.route("**/api/webhooks", (route) => json(route, WEBHOOKS));
  await page.route("**/api/webhooks/*/deliveries", (route) => json(route, DELIVERIES));
  await page.route("**/api/roles/simulate/*", (route) => json(route, SIMULATION));
  await page.route(/\/api\/users(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    options.usersRequests?.push(url);
    const search = (url.searchParams.get("search") ?? "").toLowerCase();
    const items = USERS.filter(
      (item) => !search || `${item.name} ${item.email}`.toLowerCase().includes(search),
    );
    const size = Number(url.searchParams.get("pageSize") ?? 20);
    const number = Number(url.searchParams.get("page") ?? 1);
    return json(route, {
      items: items.slice((number - 1) * size, number * size),
      total: items.length,
      page: number,
      pageSize: size,
    });
  });
}

/** Fails the test on any console error or uncaught exception (CSP violations included). */
export function trackErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on("console", (message) => {
    // A mocked 401 on the sign-in pages is expected; the browser logs every failed request.
    if (message.type() === "error" && !/status of 40[14]/.test(message.text()))
      errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return () => expect(errors, "console errors").toEqual([]);
}
