import { AdminBadge, type AdminBadgeTone } from "@/components/admin/platform";
import type { AdminListPlan } from "@/shared/admin-platform.types";

const TONE: Record<string, AdminBadgeTone> = { free: "muted", basic: "brand", pro: "ok" };

/** O plano numa lista: a etiqueta com o nome; sem plano (agência) ou sem dado, um traço. */
export function PlanChip({ plan }: { plan: AdminListPlan | null | undefined }) {
  if (!plan) return <span className="adm-muted">—</span>;
  return <AdminBadge tone={TONE[plan.code] ?? "muted"}>{plan.name}</AdminBadge>;
}
