import { AdminBadge, type AdminBadgeTone } from "@/components/admin/platform";
import type { AdminListPlan } from "@/shared/admin-platform.types";

/*
 * A cor de cada plano. Um código fora daqui cai em `muted`, o cinza do Free — por isso o Founder entra: sem ele,
 * o plano mais alto sairia com a cor do gratuito.
 *
 * `warn` é escolha do Vinicius (15/12/2026), por ser o tom mais próximo de dourado que o kit tem. Fica o registro
 * de que esse mesmo âmbar é o de "Suspensa" nos selos de status: numa linha de marca suspensa com plano Founder,
 * os dois selos saem da mesma cor, dizendo coisas diferentes.
 */
const TONE: Record<string, AdminBadgeTone> = { free: "muted", basic: "brand", pro: "ok", founder: "warn" };

/** O plano numa lista: a etiqueta com o nome; sem plano (agência) ou sem dado, um traço. */
export function PlanChip({ plan }: { plan: AdminListPlan | null | undefined }) {
  if (!plan) return <span className="adm-muted">—</span>;
  return <AdminBadge tone={TONE[plan.code] ?? "muted"}>{plan.name}</AdminBadge>;
}
