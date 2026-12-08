import { createFileRoute } from "@tanstack/react-router";

import { AdminChallengesPage } from "@/components/admin/hype-points/challenges-page";

export const Route = createFileRoute("/(private)/(admin)/admin/desafios")({
  component: AdminChallengesPage,
});
