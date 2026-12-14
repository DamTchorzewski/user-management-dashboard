import { createBrowserRouter } from "react-router";
import { AppShell } from "@/components/app-shell";
import { NotFoundPage } from "@/routes/not-found";
import { OverviewPage } from "@/routes/overview";

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
