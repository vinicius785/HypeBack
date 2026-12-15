import { createFileRoute } from "@tanstack/react-router";

import { AdminReportsPage } from "@/components/admin/community/reports/reports-page";

export const Route = createFileRoute("/(private)/(admin)/admin/denuncias")({
  component: AdminReportsPage,
});
