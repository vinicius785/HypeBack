import { createFileRoute } from "@tanstack/react-router";

import { AdminHypePointsSummaryPage } from "@/components/admin/hype-points/summary-page";
import { validateHypePointsSearch } from "@/components/admin/hype-points/summary-search";

export const Route = createFileRoute("/(private)/(admin)/admin/hype-points")({
  // Período (`from`/`to`) e estado da lista (`page`, `per_page`, `search`) ficam na URL; o padrão não aparece.
  validateSearch: validateHypePointsSearch,
  component: AdminHypePointsSummaryPage,
});
