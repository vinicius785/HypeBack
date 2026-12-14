import { apiGet } from "@/lib/http-client";

/** Plano do workspace selecionado e o que ele inclui (`GET /backoffice/plan`). O que o Admin configura em Planos chega aqui. */
export interface WorkspacePlan {
  /** `false` = a API ainda não aplica as regras de plano (nada é barrado). */
  enforced: boolean;
  audience: "workspace" | "user";
  plan: { code: string; name: string };
  /** As mesmas três origens de `AdminSubjectPlan`: `default` = padrão, `manual` = concessão do Admin, `site` = assinatura paga. */
  source: "default" | "manual" | "site";
  /** Fim da concessão, para `manual`. Para `site` o significado ainda não está estabelecido: não mostre como se fosse. */
  ends_at: string | null;
  /** Só as funcionalidades com regra no plano. Chave que não aparece = liberada. */
  features: Record<string, { enabled: boolean; limit: number | null }>;
}

export const getWorkspacePlan = () => apiGet<WorkspacePlan>("/plan");

/**
 * A configuração do plano para uma funcionalidade, sem olhar se a API já aplica os planos (`enforced`): sem regra = liberada.
 * Serve para o que só existe quando o plano manda (ex.: Franquias), onde "plano desligado" não pode abrir para todo mundo: sem o
 * plano lido (carregando ou falha), fica fechado.
 */
export function planConfigAllows(plan: Pick<WorkspacePlan, "features"> | undefined, key: string): boolean {
  if (!plan) return false;
  return plan.features[key]?.enabled ?? true;
}

/** A funcionalidade está liberada neste plano? Sem regra = liberada; com a aplicação desligada na API, tudo liberado. */
export function planAllows(plan: Pick<WorkspacePlan, "enforced" | "features"> | undefined, key: string): boolean {
  if (!plan || !plan.enforced) return true;
  return plan.features[key]?.enabled ?? true;
}
