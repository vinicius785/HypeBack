import { createFileRoute } from "@tanstack/react-router";

import { AdminOrdersPage } from "@/components/admin/hype-points/orders-page";

export const Route = createFileRoute("/(private)/(admin)/admin/pedidos")({
  component: AdminOrdersPage,
});
