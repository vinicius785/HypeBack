import { createFileRoute } from "@tanstack/react-router";

import { AdminMarketplacePage } from "@/components/admin/hype-points/marketplace-page";

export const Route = createFileRoute("/(private)/(admin)/admin/marketplace")({
  component: AdminMarketplacePage,
});
