import { createFileRoute } from "@tanstack/react-router";

import { AdminPlansPage } from "@/components/admin/plans/plans-admin-page";

export const Route = createFileRoute("/(private)/(admin)/admin/plans")({
  component: AdminPlansPage,
});
