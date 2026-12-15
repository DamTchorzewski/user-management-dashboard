import { NuqsAdapter } from "nuqs/adapters/react-router/v8";
import { createBrowserRouter, Outlet } from "react-router";
import { AppShell } from "@/components/app-shell";
import { AccountPage } from "@/features/account/account-page";
import { AuditPage } from "@/features/audit/audit-page";
import { GuestOnly, RequirePermission, RequireSession } from "@/features/auth/guards";
import {
  AcceptInvitationPage,
  ForgotPasswordPage,
  ResetPasswordPage,
} from "@/features/auth/password-pages";
import { SignInPage } from "@/features/auth/sign-in-page";
import { OverviewPage } from "@/features/dashboard/overview-page";
import { IntegrationsPage } from "@/features/integrations/integrations-page";
import { RolesPage } from "@/features/roles/roles-page";
import { ImportPage } from "@/features/users/import-page";
import { UsersPage } from "@/features/users/users-page";
import { NotFoundPage } from "@/routes/not-found";

function Root() {
  return (
    <NuqsAdapter>
      <Outlet />
    </NuqsAdapter>
  );
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: "sign-in", element: <SignInPage /> },
          { path: "forgot-password", element: <ForgotPasswordPage /> },
          { path: "reset-password", element: <ResetPasswordPage /> },
          { path: "accept-invitation", element: <AcceptInvitationPage /> },
        ],
      },
      {
        element: <RequireSession />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <OverviewPage /> },
              {
                path: "users",
                element: (
                  <RequirePermission needs={["users:read"]}>
                    <UsersPage />
                  </RequirePermission>
                ),
              },
              {
                path: "users/import",
                element: (
                  <RequirePermission needs={["users:write"]}>
                    <ImportPage />
                  </RequirePermission>
                ),
              },
              {
                path: "roles",
                element: (
                  <RequirePermission needs={["users:read"]}>
                    <RolesPage />
                  </RequirePermission>
                ),
              },
              {
                path: "audit",
                element: (
                  <RequirePermission needs={["audit:read"]}>
                    <AuditPage />
                  </RequirePermission>
                ),
              },
              { path: "integrations", element: <IntegrationsPage /> },
              { path: "account", element: <AccountPage /> },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]);
