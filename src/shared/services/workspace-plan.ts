import { apiGet } from "@/lib/http-client";

/** Plano do workspace selecionado e o que ele inclui (`GET /backoffice/plan`). O que o Admin configura em Planos chega aqui. */
export interface WorkspacePlan {
  /** `false` = a API ainda não aplica as regras de plano (nada é barrado). */
  enforced: boolean;
  audience: "workspace" | "user";
  plan: { code: string; name: string };
  source: "default" | "manual";
  ends_at: string | null;
  /** Só as funcionalidades com regra no plano. Chave que não aparece = liberada. */
  features: Record<string, { enabled: boolean; limit: number | null }>;
}

export const getWorkspacePlan = () => apiGet<WorkspacePlan>("/plan");

/** A funcionalidade está liberada neste plano? Sem regra = liberada; com a aplicação desligada na API, tudo liberado. */
export function planAllows(plan: Pick<WorkspacePlan, "enforced" | "features"> | undefined, key: string): boolean {
  if (!plan || !plan.enforced) return true;
  return plan.features[key]?.enabled ?? true;
}
