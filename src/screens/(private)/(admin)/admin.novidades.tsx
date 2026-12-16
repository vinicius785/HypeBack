import { createFileRoute } from "@tanstack/react-router";

import { AdminReleaseNotesPage } from "@/components/admin/release-notes/release-notes-page";

export const Route = createFileRoute("/(private)/(admin)/admin/novidades")({
  component: AdminReleaseNotesPage,
});
